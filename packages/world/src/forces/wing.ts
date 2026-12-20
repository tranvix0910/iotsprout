import type { WingParams } from "@iotsprout/robot";

/*
 * Wings, tailplanes and fins (T15.22): lift and drag from the angle of attack, per spanwise
 * strip, with stall.
 *
 * Attached flow (lifting-line theory for a finite wing; Anderson, "Fundamentals of
 * Aerodynamics", ch. 5):
 *
 *   α_e = α − α₀ + τ·δ                         effective angle from zero lift
 *   C_L = a·α_e,   a = 2π·AR / (AR + 2)        (the part's clAlpha)
 *   C_D = C_D0 + C_L² / (π·e·AR),   e = 0.9    profile + induced drag
 *
 * α₀ is the zero-lift angle of a cambered section (Clark-Y about −3°), δ a control surface's
 * deflection behind the strip and τ its flap effectiveness from thin-airfoil theory (Anderson
 * eq. 4.61): with E = c_f / c the flap's share of the chord and cos θ_f = 2E − 1,
 *
 *   τ = 1 − (θ_f − sin θ_f) / π                (E = 0.25 gives τ ≈ 0.61)
 *   ΔC_m,c/4 = −½·sin θ_f·(1 − cos θ_f)·δ      (the flap's nose-down moment, eq. 4.66)
 *
 * Stall: past the stall angle the flow separates from the upper surface and the strip acts as a
 * flat plate (Hoerner, "Fluid-Dynamic Lift", ch. 4): C_L = 1.1·sin 2α_e, C_D = C_D0 + 1.8·sin²α_e.
 * Its centre of pressure moves from the quarter chord back to about mid-chord (the world applies
 * the force a quarter chord further back as the flow separates), which pitches a stalled wing's
 * nose down. The two blend over BLEND_DEG degrees with a smoothstep, so lift peaks at the stall angle and
 * then falls: C_L,max = a·(α_stall − α₀), about 1.3 for the trainer wing. The negative stall is at
 * α = −α_stall (geometric), so a cambered wing stalls sooner upside down.
 *
 * Per strip the force is F = ½·ρ·|w|²·A·(C_L·l̂ + C_D·ŵ), with w the air velocity relative to the
 * strip's aerodynamic centre in the plane of its chord and normal (the spanwise part is
 * dropped), ŵ its direction and l̂ perpendicular to it. Because every strip sees its own
 * velocity (v + ω × r), a rolling wing damps itself, a tail damps pitch and a fin yaw, and the
 * inner wing of a turn flies slower than the outer one.
 *
 * Known limits: quasi-steady (no unsteady lift, no stall hysteresis or dynamic stall); a uniform
 * induced-drag factor e instead of the real spanwise lift distribution, and no downwash from the
 * wing onto the tail (the tail is more effective than on a real plane); no propeller slipstream
 * over wing or tail, so control surfaces do nothing at standstill; spanwise flow and sideslip do
 * not change the lift (no dihedral effect); flap effectiveness does not fall at large
 * deflections and a deflected flap does not change the stall angle; no Reynolds-number effects;
 * ground effect on wings is not modelled.
 */

/** Degrees over which attached flow blends into flat-plate flow past the stall. */
export const WING_BLEND_DEG = 6;
/** Oswald efficiency of the induced drag. */
export const OSWALD = 0.9;
const RAD = Math.PI / 180;

export interface WingCoefficients {
  cl: number;
  cd: number;
  /** Past the stall (attached flow is gone). */
  stalled: boolean;
  /** How far the flow has separated, 0 (attached) to 1 (a flat plate). */
  separated: number;
}

/** Aspect ratio span²/area. */
export const aspectRatio = (p: Pick<WingParams, "span" | "area">) => (p.span * p.span) / p.area;

/**
 * Pitching moment about the quarter chord per radian of flap deflection (thin-airfoil theory,
 * Anderson eq. 4.66): ∂C_m,c/4 / ∂δ = −½·sin θ_f·(1 − cos θ_f). A flap down lifts more but also
 * pushes the nose down: its lift acts behind the quarter chord. This is what lets a tailless
 * wing's elevons trim it (E = 0.25: −0.65 per radian).
 */
export function flapMoment(share: number): number {
  const e = Math.min(1, Math.max(0, share));
  const t = Math.acos(2 * e - 1);
  return -0.5 * Math.sin(t) * (1 - Math.cos(t));
}

/** Flap effectiveness τ for a flap of `share` of the total chord (thin-airfoil theory). */
export function flapEffectiveness(share: number): number {
  const e = Math.min(1, Math.max(0, share));
  const t = Math.acos(2 * e - 1);
  return 1 - (t - Math.sin(t)) / Math.PI;
}

/**
 * Lift and drag coefficients at geometric angle of attack `alpha` (radians, any value) with a
 * flap adding `flap` radians of effective angle (τ·δ).
 */
export function wingCoefficients(
  p: Pick<WingParams, "clAlpha" | "stallDeg" | "cd0" | "alpha0Deg" | "span" | "area">,
  alpha: number,
  flap = 0,
): WingCoefficients {
  // Fold into −90…90°: air from behind meets the trailing edge first, a flat plate either way.
  let a = Math.atan2(Math.sin(alpha), Math.cos(alpha));
  if (a > Math.PI / 2) a -= Math.PI;
  else if (a < -Math.PI / 2) a += Math.PI;
  const a0 = (p.alpha0Deg ?? 0) * RAD;
  const ae = a - a0 + flap;
  const ar = aspectRatio(p);
  const clLin = p.clAlpha * ae;
  const cdLin = p.cd0 + (clLin * clLin) / (Math.PI * OSWALD * ar);
  const clFlat = 1.1 * Math.sin(2 * ae);
  const cdFlat = p.cd0 + 1.8 * Math.sin(ae) ** 2;
  // Stall thresholds on α_e: (stall − α₀) above, (−stall − α₀) below.
  const s = p.stallDeg * RAD;
  const past = ae >= 0 ? ae - (s - a0) : -ae - (s + a0);
  const t = Math.min(1, Math.max(0, past / (WING_BLEND_DEG * RAD)));
  const k = t * t * (3 - 2 * t);
  return {
    cl: clLin * (1 - k) + clFlat * k,
    cd: cdLin * (1 - k) + cdFlat * k,
    stalled: past > 0,
    separated: k,
  };
}

type V = { x: number; y: number; z: number };
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;

export interface StripForce {
  /** Force in the same frame as the inputs, N. */
  force: V;
  /** Angle of attack, radians (geometric, before α₀ and the flap). */
  alpha: number;
  /** Air speed in the chord-normal plane, m/s. */
  speed: number;
  /** Lift (perpendicular to the flow) and drag (along it), N. */
  lift: number;
  drag: number;
  stalled: boolean;
  separated: number;
}

/**
 * Force on one strip of area `area` for air velocity `w` relative to the strip, with the strip's
 * chord `c` (leading edge forward), normal `n` (lift side) and span `s` unit vectors, all in one
 * frame.
 */
export function stripForce(
  p: Pick<WingParams, "clAlpha" | "stallDeg" | "cd0" | "alpha0Deg" | "span" | "area">,
  area: number,
  w: V,
  c: V,
  n: V,
  flap: number,
  rho: number,
): StripForce {
  const wc = dot(w, c),
    wn = dot(w, n);
  const speed = Math.hypot(wc, wn);
  const zero = { x: 0, y: 0, z: 0 };
  if (speed < 1e-3)
    return { force: zero, alpha: 0, speed: 0, lift: 0, drag: 0, stalled: false, separated: 0 };
  // α = 0 when the air comes straight at the leading edge (w along −c); positive from below.
  const alpha = Math.atan2(wn, -wc);
  const { cl, cd, stalled, separated } = wingCoefficients(p, alpha, flap);
  const q = 0.5 * rho * speed * speed * area;
  // Unit flow direction in (c, n) and lift perpendicular to it, toward +n for positive α.
  const dc = wc / speed,
    dn = wn / speed;
  const lc = dn,
    ln = -dc;
  const fc = q * (cl * lc + cd * dc);
  const fn = q * (cl * ln + cd * dn);
  return {
    force: { x: c.x * fc + n.x * fn, y: c.y * fc + n.y * fn, z: c.z * fc + n.z * fn },
    alpha,
    speed,
    lift: q * cl,
    drag: q * cd,
    stalled,
    separated,
  };
}
