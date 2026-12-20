import type { Collider, RigidBody } from "@dimforge/rapier3d-compat";
import { dot, headingOf, rotate, type V3 } from "../math";
import { STEP_S, type World, type WorldPlugin } from "../world";
import type { Opponent } from "../worldSpec";
import { applyPair, contactsOf, inverseMassAt, scale, slipVelocity } from "./contact";

/*
 * The built-in opponent of the sumo ring (W14, T15.25): a two-wheeled box robot driven by an
 * AI written in TypeScript, so a learner has someone to push. Its body is one frictionless box
 * collider; this model adds what its two wheels do on the floor, as impulses before each step,
 * the way rollerWheel.ts and track.ts do for theirs.
 *
 * Each wheel sits at ±width/2 across the box. Along the wheel's rolling direction f it pushes
 * with the force of a DC gear motor in its speed-force form (any motor text, e.g. Hughes,
 * "Electric Motors and Drives", ch. 3; dcMotor.ts in torque form):
 *
 *   F = F_stall · (duty − v / v₀)
 *
 * with v the wheel's ground speed along f, F_stall the stall torque over the wheel radius and
 * v₀ the no-load speed. At duty 0 this is −F_stall·v/v₀: a shorted motor braking, as a
 * switched-off robot's wheels do. Across f the tyre grips: the impulse that cancels the
 * sideways slip of the free body, J = −s / k, with k the inverse effective mass at the contact
 * point (contact.ts). Both are capped by Coulomb friction, √(F_f² + F_s²) ≤ μ·N, with N the
 * normal force Rapier's solver put on that side's floor contacts in the previous step. A robot
 * that lifts the opponent on its scoop takes its weight off the floor, and so its grip.
 *
 * The defaults are a mini sumo on two N20 gear motors at 7.4 V (6 V, 300 rpm, 0.6 kgf·cm,
 * 43 mm wheels): F_stall = 0.0589 N·m × 7.4/6 / 0.0215 m = 3.4 N per wheel,
 * v₀ = 31.4 rad/s × 7.4/6 × 0.0215 m = 0.83 m/s.
 *
 * The AI ("hunter") reads positions straight from the world: it turns toward the learner's
 * robot and pushes, and once it comes within `EDGE_MARGIN` of the ring's edge with nobody in
 * front of it, it drives back toward the centre. "passive" never drives.
 *
 * Known limits: the opponent knows where the robot is (no sensors, so it cannot be fooled by
 * hiding); its wheels are not bodies (no wheel inertia, no rolling resistance); the normal force
 * is the previous step's; friction is one coefficient (static = kinetic); it sees the ring as a
 * circle (a rectangular zone is treated as having no edge); one opponent model, no scoop or
 * flag of its own.
 */

/** Stall force per wheel (N) and no-load speed (m/s) of the default N20 drive at 7.4 V. */
export const OPPONENT_STALL_FORCE = 3.4;
export const OPPONENT_NO_LOAD_SPEED = 0.83;
/** The hunter turns back once its centre is this close to the ring's edge, m. */
export const EDGE_MARGIN = 0.07;
/** Steering gain of the hunter: duty difference per radian of heading error. */
const TURN_GAIN = 1.2;
/** Closer than this, m, the hunter is pushing the robot and keeps going at the edge. */
const PUSH_RANGE = 0.17;

/** Drive force of one wheel along its rolling direction, N: F_stall·(duty − v/v₀). */
export function wheelForce(
  duty: number,
  v: number,
  stall = OPPONENT_STALL_FORCE,
  v0 = OPPONENT_NO_LOAD_SPEED,
): number {
  const d = Math.max(-1, Math.min(1, duty));
  return stall * (d - v / v0);
}

/**
 * Caps a wheel's forward and sideways force to the friction circle √(f² + s²) ≤ μN; returns
 * the scaled pair.
 */
export function frictionCircle(f: number, s: number, muN: number): [number, number] {
  const m = Math.hypot(f, s);
  if (!(muN > 0)) return [0, 0];
  if (m <= muN) return [f, s];
  const k = muN / m;
  return [f * k, s * k];
}

/** Left and right duties of the hunter, from its pose and the target's, before clamping. */
export function hunterDuties(
  o: { x: number; z: number; heading: number },
  target: { x: number; z: number },
  power: number,
): [number, number] {
  // Heading 0 faces +x; positive is counter-clockwise seen from above, so the bearing to a
  // point is atan2(−dz, dx).
  const bearing = (Math.atan2(-(target.z - o.z), target.x - o.x) * 180) / Math.PI;
  let e = (((bearing - o.heading + 540) % 360) - 180) * (Math.PI / 180);
  e = Math.max(-1.5, Math.min(1.5, e));
  // Facing away, turn on the spot; facing it, drive and steer. A left turn speeds up the right.
  const forward = power * Math.max(0, Math.cos(e));
  const turn = power * TURN_GAIN * e;
  return [forward - turn, forward + turn];
}

interface Driven {
  spec: Opponent;
  body: RigidBody;
  collider: Collider;
  duties: [number, number];
}

/** Opponent bodies the world built, with the AI's current duties for telemetry. */
export type OpponentState = Driven;

export function opponentPlugin(opponents: OpponentState[]): WorldPlugin {
  return {
    name: "opponent",
    beforeStep(w) {
      const robot = w.chassis.translation();
      for (const o of opponents) {
        const t = o.body.translation();
        const q = o.body.rotation();
        o.duties = decide(w, o, t, headingOf(q), robot);
        const forward = rotate(q, { x: 1, y: 0, z: 0 });
        const side = rotate(q, { x: 0, y: 0, z: 1 });
        // Floor contacts of the box, split by side (left is −z in the box frame).
        const own = new Set([o.body.handle]);
        const contacts = contactsOf(w, o.collider, own).filter((c) => w.ground.has(c.other.handle));
        for (const [i, sign] of [
          [0, -1],
          [1, 1],
        ] as const) {
          const mine = contacts.filter((c) => {
            const r = { x: c.at.x - t.x, y: c.at.y - t.y, z: c.at.z - t.z };
            return Math.sign(dot(r, side) || sign) === sign;
          });
          const n = mine.reduce((s, c) => s + c.force, 0);
          if (!(n > 0)) continue;
          // The wheel's contact patch: under the box, on that side.
          const at = {
            x: t.x + side.x * sign * (o.spec.size[2] / 2),
            y: t.y - o.spec.size[1] / 2,
            z: t.z + side.z * sign * (o.spec.size[2] / 2),
          };
          const other = mine[0]!.other;
          const slip = slipVelocity(o.body, other, at);
          const vf = dot(slip, forward);
          const vs = dot(slip, side);
          const drive = wheelForce(o.duties[i]!, vf);
          // The sideways force that stops the slip in one step, shared by the two wheels.
          const k = inverseMassAt(o.body, at, side);
          const grip = k > 0 ? -vs / (k * STEP_S * 2) : 0;
          const [ff, fs] = frictionCircle(drive, grip, o.spec.friction * n);
          const impulse = scale(
            {
              x: forward.x * ff + side.x * fs,
              y: forward.y * ff + side.y * fs,
              z: forward.z * ff + side.z * fs,
            },
            STEP_S,
          );
          applyPair(o.body, other, at, impulse);
          w.forces.set(`${o.spec.id}:${i ? "right" : "left"}`, {
            at,
            force: { x: forward.x * ff, y: 0, z: forward.z * ff },
          });
        }
      }
    },
  };
}

function decide(w: World, o: OpponentState, t: V3, heading: number, robot: V3): [number, number] {
  const s = o.spec;
  if (s.ai === "passive" || w.steps < s.startMs) return [0, 0];
  const ring = s.ring ? w.spec.goals.find((g) => g.id === s.ring) : undefined;
  if (ring?.radius !== undefined) {
    const [cx, cz] = ring.center;
    const fromCentre = Math.hypot(t.x - cx, t.z - cz);
    const robotOut = Math.hypot(robot.x - cx, robot.z - cz) > ring.radius;
    const near = Math.hypot(robot.x - t.x, robot.z - t.z) < PUSH_RANGE;
    // The robot is out (the bout is won), or the hunter is at the edge with nobody to push:
    // drive back to the middle and wait there.
    if (robotOut || (!near && fromCentre > ring.radius - EDGE_MARGIN))
      return fromCentre < 0.05
        ? [0, 0]
        : hunterDuties({ x: t.x, z: t.z, heading }, { x: cx, z: cz }, s.power);
  }
  return hunterDuties({ x: t.x, z: t.z, heading }, robot, s.power);
}
