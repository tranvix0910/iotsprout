import type { RigidBody } from "@dimforge/rapier3d-compat";
import type { EnvelopeParams } from "@iotsprout/robot";
import { dot, rotate, type V3 } from "../math";
import { RHO } from "./rotor";
import type { WorldPlugin } from "../world";

/**
 * A lighter-than-air envelope (D2, the blimp): static lift and the air's resistance to turning.
 *
 *   Lift   L = (ρ_air − ρ_gas) · g · V           (Archimedes; acts straight up at the centre of
 *                                                 buoyancy, the envelope's centre)
 *   Damping τ = −ρ · C_n · D · L⁴ / 64 · |ω| ω    (yaw and pitch, cross-flow drag of a slender
 *                                                 body: each slice of the hull at distance x from
 *                                                 the middle moves sideways at ω·x and feels
 *                                                 ½ ρ C_n D (ω x)², integrated over the length)
 *   Roll   τ = −c_roll · ω                        (skin friction only, small and linear)
 *
 * With helium (0.169 kg/m³) at sea level (1.225 kg/m³), every cubic metre lifts 1.056 kg. The
 * lift acts above the centre of mass (the gondola hangs below the bag), so the blimp rights
 * itself like a pendulum: pitch and roll are stable without any control.
 *
 * The translational drag is the flight plugin's body drag (wind.ts, C_d = 1 on the bounding box),
 * which for a blimp is most of the story: it flies at the speed where thrust equals drag.
 *
 * Known limits: no added mass (a real blimp also has to push about its own volume of air when it
 * speeds up, which makes it accelerate and turn about half as fast as here), constant air and
 * gas density (no change with height or temperature, no superheat in sunlight, no leaks), a
 * rigid envelope (no flexing), no Munk moment (the destabilising pitch moment of a hull flying
 * at an angle of attack), and no fin forces (the blimp has no fins).
 */

/** Cross-flow drag coefficient of the hull's slices (a cylinder in cross flow, Hoerner ch. 3). */
export const ENVELOPE_CN = 1.0;
/** Linear roll damping, N·m·s/rad: skin friction of the bag. */
export const ENVELOPE_ROLL_DAMPING = 0.002;

/** Net static lift of an envelope, N (before the weight of the skin and everything it carries). */
export function envelopeLift(p: EnvelopeParams, g = 9.81, rho = RHO): number {
  return (rho - p.gasDensity) * g * p.volume;
}

/**
 * Damping torque about one axis across the hull (yaw or pitch) at rate `w` rad/s, N·m:
 * ∫ ½ ρ C_n D (ω x)² · x dx over both halves = ρ C_n D L⁴ ω |ω| / 64, against the motion.
 */
export function envelopeTurnDamping(p: EnvelopeParams, w: number, rho = RHO): number {
  return (-(rho * ENVELOPE_CN * p.diameter * p.length ** 4) / 64) * Math.abs(w) * w;
}

export interface EnvelopeState {
  id: string;
  params: EnvelopeParams;
  body: RigidBody;
  /** Centre of buoyancy in the body's frame. */
  at: V3;
  /** Unit hull axis (the part's x) in the body's frame. */
  axis: V3;
}

const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });

/** Lift at the centre of buoyancy and turning damping, as impulses every step of `dt` s. */
export function envelopePlugin(envelopes: EnvelopeState[], dt: number): WorldPlugin {
  return {
    name: "envelope",
    beforeStep(w) {
      for (const e of envelopes) {
        const q = e.body.rotation();
        const at = add(e.body.translation(), rotate(q, e.at));
        const lift = { x: 0, y: envelopeLift(e.params, w.spec.gravity), z: 0 };
        e.body.applyImpulseAtPoint(scale(lift, dt), at, true);
        w.forces.set(e.id, { at, force: lift });
        // Split the rotation rate into roll (along the hull) and the cross-hull rest.
        const om = e.body.angvel();
        const axis = rotate(q, e.axis);
        const along = dot(om, axis);
        const cross = add(om, scale(axis, -along));
        const c = Math.hypot(cross.x, cross.y, cross.z);
        const turn = c > 0 ? scale(cross, envelopeTurnDamping(e.params, c) / c) : cross;
        const roll = scale(axis, -ENVELOPE_ROLL_DAMPING * along);
        e.body.applyTorqueImpulse(scale(add(turn, roll), dt), true);
      }
    },
  };
}
