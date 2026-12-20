import type { ThrusterParams } from "@iotsprout/robot";

/*
 * A water thruster (a propeller in a duct, driven by a brushed or brushless motor), from its
 * bollard-pull figures (T200 datasheet, hobby boat units).
 *
 * Command c is −1…1 (a motor driver's duty, or a bidirectional ESC's throttle). Motor speed is
 * about proportional to c, and propeller thrust to speed squared (momentum theory; Carlton,
 * "Marine Propellers and Propulsion", ch. 6), so at the mooring (no water speed):
 *
 *   T0 = T_max·c·|c|, T_max = forward or reverse bollard thrust
 *
 * Moving through the water the propeller's blades meet the water at a smaller angle and push
 * less. To first order thrust falls linearly with the advance ratio, to zero when the water
 * arrives as fast as the blades screw through it (the pitch speed V_p·|c|):
 *
 *   T = T0·(1 − u/(V_p·|c|)),   u = water speed into the duct along the thrust
 *
 * clamped to [0, T0] in magnitude (a slowed propeller never pulls backward here). Current is
 * I = I_max·|c|³ (shaft power goes with speed cubed).
 *
 * Known limits: no motor time constant (thrust follows the command at once); thrust does not
 * sag with the battery voltage; no cavitation, ventilation near the surface or prop walk; the
 * thrust line is the part's axis through its centre.
 */

/** Default pitch speed, m/s. */
export const PITCH_SPEED = 3;

/** Bollard thrust for command c (−1…1), N (sign: along the thrust axis). */
export function thrusterBollard(p: ThrusterParams, c: number): number {
  const k = Math.max(-1, Math.min(1, c));
  return (k >= 0 ? p.forwardThrust : p.reverseThrust) * k * Math.abs(k);
}

/** Thrust for command c with the water arriving at `u` m/s along the thrust axis, N. */
export function thrusterThrust(p: ThrusterParams, c: number, u = 0): number {
  const t0 = thrusterBollard(p, c);
  if (t0 === 0) return 0;
  const vp = (p.pitchSpeed ?? PITCH_SPEED) * Math.min(1, Math.abs(c));
  // u is positive when the thruster moves along its own thrust (water coming in at the inlet).
  const along = Math.sign(t0) * u;
  return t0 * Math.min(1, Math.max(0, 1 - along / vp));
}

/** Current for command c, A. */
export const thrusterCurrent = (p: ThrusterParams, c: number) =>
  p.maxCurrent * Math.min(1, Math.abs(c)) ** 3;
