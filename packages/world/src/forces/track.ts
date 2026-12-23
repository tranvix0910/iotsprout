import type { Collider, RigidBody } from "@dimforge/rapier3d-compat";
import { dot, rotate, type V3 } from "../math";
import { STEP_S, type WorldPlugin } from "../world";
import { dcMotor, dcMotorDrive, supplyCurrent, type DcMotorConstants } from "./dcMotor";
import {
  applyPair,
  combine,
  contactsOf,
  cross,
  inverseMassAt,
  norm,
  scale,
  slipVelocity,
  tangent,
  unit,
} from "./contact";

/**
 * A rubber track (W7). The motor turns the drive sprocket; the belt's lower run lies on the
 * ground along a strip and moves backward relative to the hull at the belt speed u = ω·r. Where
 * the belt touches the ground, friction acts between the ground and the belt surface, so the
 * slip at a contact point is the hull's velocity there minus the belt's: s = v − u·f, with f the
 * track's forward direction in the ground plane. Coulomb friction opposes s in every direction
 * of the ground plane, up to μ·N: along f it is the traction that drives the vehicle, across f it
 * is the side friction that a tank must overcome to turn (skid steering; Wong, "Theory of Ground
 * Vehicles", 4th ed., chapter 7, on the mechanics of skid-steered tracked vehicles).
 *
 * The belt has its own speed state. Each step solves the belt and its contacts together,
 * implicitly, so the stiff friction cannot make the 1 ms step unstable:
 *
 *   m_b·(u' − u) = c·dt·(u₀ − u') − Σ J_f,i      the motor's viscous form, F = c·(u₀ − u)
 *   J_f,i        = (u' − v_f,i) / k_i            impulse that removes the slip along f at contact i
 *
 * where c = b/r² and u₀ = ω₀·r come from the dcMotor model (b its damping, ω₀ its free speed at
 * the applied voltage), m_b is the belt and sprocket mass, and k_i the inverse effective mass of
 * the track body at contact i along f, times the number of contacts so they share the work.
 * Side impulses cancel the side slip the same way. Each contact's impulse is then held inside
 * its friction circle, |J_i| ≤ μ·N_i·dt, and the belt speed is recomputed from the impulses that
 * were really applied, so a stalled or spinning track behaves.
 *
 * Kinematics this gives (tested): both tracks at the same speed drive straight at v ≈ u; equal
 * and opposite speeds turn the tank on the spot, more slowly than wheels would because the side
 * friction along the strip resists the turn; with grip the tank climbs a 15° ramp.
 *
 * Known limits: the belt is inextensible and does not sag; no rolling resistance or internal
 * belt friction; the contact pressure is wherever Rapier finds contacts (the strip's corners on
 * a flat floor), not spread evenly under the road wheels; no grousers or soft-soil shear (the
 * Bekker and Janosi-Hanamoto models); the belt's mass is the part's mass and the motor's rotor
 * inertia is ignored.
 */

export interface TrackState {
  /** Belt speed, m/s, positive when it drives the vehicle forward. */
  speed: number;
  /** Motor winding current, A. */
  current: number;
  /** Current drawn from the battery, A (see supplyCurrent). */
  supply: number;
}

/** The belt speed after one step and the traction impulse along f at each contact (N·s). */
export function trackStep(
  belt: { speed: number; mass: number },
  motor: { c: number; u0: number },
  contacts: { vf: number; k: number; limit: number }[],
  dt: number,
): { speed: number; impulses: number[] } {
  const { mass } = belt;
  const n = Math.max(1, contacts.length);
  let lhs = mass + motor.c * dt;
  let rhs = mass * belt.speed + motor.c * dt * motor.u0;
  for (const c of contacts) {
    if (!(c.k > 0)) continue;
    lhs += 1 / (c.k * n);
    rhs += c.vf / (c.k * n);
  }
  const free = rhs / lhs;
  const impulses = contacts.map((c) =>
    c.k > 0 ? Math.max(-c.limit, Math.min(c.limit, (free - c.vf) / (c.k * n))) : 0,
  );
  const total = impulses.reduce((s, j) => s + j, 0);
  return {
    speed: (mass * belt.speed + motor.c * dt * motor.u0 - total) / (mass + motor.c * dt),
    impulses,
  };
}

export interface Track {
  id: string;
  /** The track body (fixed to the hull). */
  body: RigidBody;
  /** The hull, whose rotation gives the track's forward direction. */
  hull: RigidBody;
  colliders: Collider[];
  /** Sprocket radius, m. */
  radius: number;
  /** Belt and sprocket mass, kg. */
  mass: number;
  friction: number;
  /** Forward direction of the belt in the hull frame. */
  forward: V3;
  motor?: { actuator: string; constants: DcMotorConstants };
  state: TrackState;
}

/** Drives every track before each step: motor, belt and ground friction together. */
export function trackPlugin(tracks: Track[]): WorldPlugin {
  let own: Set<number> | undefined;
  return {
    name: "track",
    beforeStep(w) {
      own ??= new Set(w.robotBodies.map((b) => b.handle));
      const supply = w.battery?.voltage();
      let amps = 0;
      for (const t of tracks) {
        const m = t.motor;
        const duty = m ? Math.max(-1, Math.min(1, w.input(m.actuator))) : 0;
        const volts = m ? duty * (supply ?? m.constants.ratedVolts) : 0;
        const drive = m ? dcMotorDrive(m.constants, volts) : { target: 0, damping: 0 };
        const motor = { c: drive.damping / t.radius ** 2, u0: drive.target * t.radius };
        const fwd = rotate(t.hull.rotation(), t.forward);
        const contacts = t.colliders.flatMap((c) => contactsOf(w, c, own!));
        const n = Math.max(1, contacts.length);
        const per = contacts.map((c) => {
          const f = unit(tangent(fwd, c.normal));
          const side = unit(cross(c.normal, f));
          const slip = slipVelocity(t.body, c.other, c.at);
          return {
            c,
            f,
            side,
            vf: dot(slip, f),
            vs: dot(slip, side),
            k: inverseMassAt(t.body, c.at, f),
            ks: inverseMassAt(t.body, c.at, side),
            limit: combine(t.friction, c.other) * c.force * STEP_S,
          };
        });
        const solved = trackStep(
          { speed: t.state.speed, mass: t.mass },
          motor,
          per.map((p) => ({ vf: p.vf, k: p.k, limit: p.limit })),
          STEP_S,
        );
        let applied = 0;
        per.forEach((p, i) => {
          const jf = solved.impulses[i]!;
          const js = p.ks > 0 ? -p.vs / (p.ks * n) : 0;
          // The friction circle: scale both components back together.
          const mag = Math.hypot(jf, js);
          const s = mag > p.limit && mag > 0 ? p.limit / mag : 1;
          applied += jf * s;
          const j = {
            x: p.f.x * jf * s + p.side.x * js * s,
            y: p.f.y * jf * s + p.side.y * js * s,
            z: p.f.z * jf * s + p.side.z * js * s,
          };
          if (norm(j) > 0) applyPair(t.body, p.c.other, p.c.at, j);
        });
        // The belt sees the traction that was really applied.
        t.state.speed =
          (t.mass * t.state.speed + motor.c * STEP_S * motor.u0 - applied) /
          (t.mass + motor.c * STEP_S);
        if (m) {
          t.state.current = dcMotor(m.constants, volts, t.state.speed / t.radius).current;
          t.state.supply = supplyCurrent(t.state.current, duty);
          amps += t.state.supply;
        }
        if (per.length) {
          const mid = per.reduce(
            (a, p) => ({ x: a.x + p.c.at.x, y: a.y + p.c.at.y, z: a.z + p.c.at.z }),
            {
              x: 0,
              y: 0,
              z: 0,
            },
          );
          w.forces.set(`track:${t.id}`, {
            at: scale(mid, 1 / per.length),
            force: scale(fwd, applied / STEP_S),
          });
        }
      }
      // The wheel motors drained the pack already this step; add the tracks' share.
      if (amps && w.battery) {
        const wheels = w.battery.current;
        w.battery.drain(amps, STEP_S);
        w.battery.current += wheels;
      }
    },
  };
}
