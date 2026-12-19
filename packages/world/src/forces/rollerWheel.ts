import type { Collider, RigidBody } from "@dimforge/rapier3d-compat";
import { dot, rotate, type V3 } from "../math";
import { STEP_S, type WorldPlugin } from "../world";
import {
  applyPair,
  combine,
  contactsOf,
  cross,
  inverseMassAt,
  scale,
  slipVelocity,
  tangent,
  unit,
} from "./contact";

/**
 * Mecanum and omni wheels (W5, W6, W10). The rim carries free rollers. A roller is a small wheel
 * of its own: it rolls freely across its axis and grips only along it. So the floor can push
 * the wheel only along the roller axis of the roller that touches it (any mechanics text on
 * omnidirectional platforms, e.g. Siegwart, Nourbakhsh and Scaramuzza, "Introduction to
 * Autonomous Mobile Robots", 2nd ed., §3.2.3, the Swedish wheel).
 *
 * With the wheel axle `a`, the floor normal `n` and the rolling direction f = a × n (the way the
 * robot moves when the wheel turns positively about `a`), the touching roller's axis is
 *
 *   r = cos(α)·a_t + sin(α)·f,      a_t = a with its normal part removed
 *
 * for a roller angle α to the axle: 45° on a mecanum wheel (the sign is its hand), 90° on an
 * omni wheel (rollers along the rim, so it slides freely along its axle).
 *
 * The wheel's colliders are frictionless in Rapier, which only gives the normal force N. Before
 * each step this model takes the slip of each contact point along r (the wheel's surface
 * velocity there, relative to the floor) and applies the impulse that cancels it on the free
 * wheel, J = −s / k with k the wheel's inverse effective mass at the point along r, capped by
 * Coulomb friction |J| ≤ μ·N·dt and shared between the contact points. A real wheel is coupled
 * to the robot, so the same impulse corrects less than all the slip; slip decays over a few
 * steps instead of overshooting, which keeps the explicit 1 ms step stable.
 *
 * Kinematics this gives (tested): on a mecanum vehicle with the rollers in an "X" seen from
 * above, all wheels forward drives forward, the front-left and rear-right wheels forward with the
 * other two backward strafes sideways; three omni wheels at 120° turning the same way spin the
 * robot on the spot.
 *
 * Known limits: ideal rollers (no rolling resistance, no gaps between rollers, so no vibration);
 * the roller axis is taken at the contact point, not from the roller that is really there;
 * the normal force is the previous step's; friction is one coefficient (static = kinetic); a
 * wheel on a slope or a ball (W10) uses the contact normal, so it works there too, but rollers
 * touching anything other than the floor plane are not checked.
 */

/** Unit axis of the roller touching the floor, world frame. */
export function rollerAxis(axle: V3, normal: V3, angleDeg: number): V3 {
  const at = unit(tangent(axle, normal));
  const f = unit(cross(axle, normal));
  const a = (angleDeg * Math.PI) / 180;
  return unit({
    x: Math.cos(a) * at.x + Math.sin(a) * f.x,
    y: Math.cos(a) * at.y + Math.sin(a) * f.y,
    z: Math.cos(a) * at.z + Math.sin(a) * f.z,
  });
}

/**
 * The friction impulse along unit roller axis `r` for a contact slipping at `slip` (m/s):
 * −(slip·r)/k shared over `share` contact points, capped at `limit` (μ·N·dt), N·s.
 */
export function rollerImpulse(slip: V3, r: V3, k: number, share: number, limit: number): number {
  if (!(k > 0) || !(limit > 0)) return 0;
  const j = -dot(slip, r) / (k * Math.max(1, share));
  return Math.max(-limit, Math.min(limit, j));
}

/**
 * Body velocities of a mecanum vehicle from its wheel speeds (inverse kinematics inverted):
 * vx forward, vy to the left, ω counter-clockwise from above, for wheels of radius `r` at
 * ±lx along and ±ly across, rollers in an "X". Wheel order: front-left, front-right, rear-left,
 * rear-right, each rad/s forward. Siegwart et al. §3.2.3; Lynch and Park, "Modern Robotics",
 * §13.2.
 */
export function mecanumVelocity(
  w: [number, number, number, number],
  r: number,
  lx: number,
  ly: number,
): { vx: number; vy: number; omega: number } {
  const [fl, fr, rl, rr] = w;
  return {
    vx: (r / 4) * (fl + fr + rl + rr),
    vy: (r / 4) * (-fl + fr + rl - rr),
    omega: (r / (4 * (lx + ly))) * (-fl + fr - rl + rr),
  };
}

/** A wheel with rollers: its body, the joint axis in the parent frame and its colliders. */
export interface RollerWheel {
  id: string;
  body: RigidBody;
  parent: RigidBody;
  axis: V3;
  colliders: Collider[];
  /** Roller angle to the axle, degrees. */
  angle: number;
  friction: number;
}

/** Applies the roller friction of every roller wheel before each step. */
export function rollerWheelPlugin(wheels: RollerWheel[]): WorldPlugin {
  // Rollers grip anything but the wheel's own body and the frame it turns in, so a ballbot's
  // wheels drive its ball, a robot body that has no joint (W10).
  const own = wheels.map((x) => new Set([x.body.handle, x.parent.handle]));
  return {
    name: "rollerWheel",
    beforeStep(w) {
      for (const [i, wheel] of wheels.entries()) {
        const axle = rotate(wheel.parent.rotation(), wheel.axis);
        const contacts = wheel.colliders.flatMap((c) => contactsOf(w, c, own[i]!));
        for (const c of contacts) {
          const r = rollerAxis(axle, c.normal, wheel.angle);
          const slip = slipVelocity(wheel.body, c.other, c.at);
          const k = inverseMassAt(wheel.body, c.at, r);
          const limit = combine(wheel.friction, c.other) * c.force * STEP_S;
          const j = rollerImpulse(slip, r, k, contacts.length, limit);
          if (j !== 0) applyPair(wheel.body, c.other, c.at, scale(r, j));
        }
      }
    },
  };
}
