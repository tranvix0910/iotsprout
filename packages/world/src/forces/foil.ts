import type { FoilParams } from "@iotsprout/robot";

/*
 * A lifting surface: a keel, a rudder blade or a sail. Up to the stall the lift coefficient
 * grows with the angle of attack α as for a finite wing (lifting-line theory, Anderson,
 * "Fundamentals of Aerodynamics", ch. 5):
 *
 *   C_L = a·α,   a = 2π·AR / (AR + 2),   C_D = C_D0 + C_L² / (π·e·AR), e = 0.9
 *
 * Past the stall the flow separates and the surface acts as a flat plate (Hoerner,
 * "Fluid-Dynamic Lift", ch. 4): C_L = 1.1·sin 2α, C_D = C_D0 + 1.8·sin²α. The two blend over the
 * BLEND degrees after the stall, so the force has no jump. Flow from behind (a boat going
 * astern) uses the same curves with the trailing edge leading.
 *
 * The force is F = ½·ρ·|w|²·A·(C_L·l̂ + C_D·ŵ) with w the fluid's velocity relative to the
 * surface in the plane of its chord and normal (spanwise flow is ignored), ŵ its direction
 * (drag) and l̂ perpendicular to it (lift).
 *
 * Known limits: quasi-steady (no unsteady lift, no stall hysteresis); no camber (a sail's lift
 * at zero angle is ignored, which a soft sail does not have anyway until it fills); the
 * aspect ratio's effect is the elliptic-wing formula; no interaction between sail and keel or
 * hull (no downwash, no ventilation of a keel near the surface).
 */

/** Degrees over which attached flow blends into flat-plate flow after the stall. */
export const BLEND_DEG = 8;
const RAD = Math.PI / 180;

/** Lift and drag coefficients at angle of attack α (radians, any value). */
export function foilCoefficients(p: FoilParams, alpha: number): { cl: number; cd: number } {
  // Fold into −90…90°: flow from behind is a foil with the trailing edge leading.
  let a = Math.atan2(Math.sin(alpha), Math.cos(alpha));
  if (a > Math.PI / 2) a -= Math.PI;
  else if (a < -Math.PI / 2) a += Math.PI;
  const slope = (2 * Math.PI * p.aspectRatio) / (p.aspectRatio + 2);
  const clLin = slope * a;
  const cdLin = p.cd0 + (clLin * clLin) / (Math.PI * 0.9 * p.aspectRatio);
  const clFlat = 1.1 * Math.sin(2 * a);
  const cdFlat = p.cd0 + 1.8 * Math.sin(a) ** 2;
  const s = p.stallDeg * RAD;
  const t = Math.min(1, Math.max(0, (Math.abs(a) - s) / (BLEND_DEG * RAD)));
  const k = t * t * (3 - 2 * t);
  return { cl: clLin * (1 - k) + clFlat * k, cd: cdLin * (1 - k) + cdFlat * k };
}

/**
 * Force on a foil in its own (chord, normal) plane for fluid velocity w relative to it, given
 * as components along the chord (`wc`) and the normal (`wn`), m/s. Returns the force along the
 * chord and the normal, N.
 */
export function foilForce(
  p: FoilParams,
  wc: number,
  wn: number,
  rho: number,
): { fc: number; fn: number; alpha: number } {
  const speed = Math.hypot(wc, wn);
  if (speed < 1e-6) return { fc: 0, fn: 0, alpha: 0 };
  // α = 0 when the fluid comes straight at the leading edge (w along −chord).
  const alpha = Math.atan2(wn, -wc);
  const { cl, cd } = foilCoefficients(p, alpha);
  const q = 0.5 * rho * speed * speed * p.area;
  const [dc, dn] = [wc / speed, wn / speed];
  // Lift is perpendicular to the flow: (wn, −wc)/|w| in (chord, normal) coordinates.
  return { fc: q * (cl * dn + cd * dc), fn: q * (-cl * dc + cd * dn), alpha };
}
