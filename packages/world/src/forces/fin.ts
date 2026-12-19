import type { FinParams } from "@iotsprout/robot";

/*
 * A flapping tail fin (robot fish, S6), as a simplified reactive model after Lighthill's
 * elongated-body theory ("Note on the swimming of slender fish", J. Fluid Mech. 9, 1960): the
 * fin pushes water sideways and backwards, and the reaction pushes the fish forward roughly in
 * proportion to the square of how fast the fin sweeps sideways, less the part used up by the
 * fish's own forward speed:
 *
 *   T = ½·ρ·C_T·A·|v_lat|·max(0, |v_lat| − U)
 *
 * v_lat is the fin's sideways speed through the water at its centre of area and U the forward
 * speed of the fin. Flapping at amplitude θ0 and frequency f with the fin's centre a distance
 * L behind the hinge, v_lat peaks at 2π·f·θ0·L, so at rest the mean thrust is
 * ¼·ρ·C_T·A·(2π·f·θ0·L)², growing with the square of both amplitude and frequency.
 *
 * Known limits: no wake or vortex model, so no Strouhal-number optimum; the fin is rigid; the
 * sideways reaction is left to the fin's ordinary drag; C_T is a fitted constant.
 */

/** Mean-free thrust of a fin sweeping sideways at v_lat while moving forward at u, N. */
export function finThrust(p: FinParams, vLat: number, u: number, rho: number): number {
  const s = Math.abs(vLat);
  return 0.5 * rho * p.thrustCoefficient * p.area * s * Math.max(0, s - u);
}

/** Mean thrust at rest for flapping at amplitude θ0 (rad) and frequency f (Hz), N. */
export function finMeanThrust(p: FinParams, theta0: number, f: number, rho: number): number {
  const peak = 2 * Math.PI * f * theta0 * p.length;
  // The mean of sin² over a cycle is ½.
  return 0.25 * rho * p.thrustCoefficient * p.area * peak * peak;
}
