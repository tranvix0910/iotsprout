import type { RotorHeadParams } from "@iotsprout/robot";

/*
 * A helicopter rotor (T15.22, D8): blade-element momentum theory with uniform inflow
 * (Leishman, "Principles of Helicopter Aerodynamics", ch. 3; Johnson, "Helicopter Theory",
 * ch. 2). For a rotor of radius R, solidity σ = N_b·c / (π·R), blade lift slope a and
 * collective pitch θ₀, spinning at Ω:
 *
 *   C_T = (σ·a / 2)·(θ₀/3 − λ/2)               thrust coefficient (untwisted blade)
 *   λ   = λ_c + λ_i,   λ_i = C_T / (2·√(μ² + λ²))   inflow: climb plus induced (Glauert)
 *   T   = C_T·ρ·π·R²·(Ω·R)²
 *   C_Q = C_T·λ + σ·C_d0 / 8                     induced plus profile torque
 *   Q   = C_Q·ρ·π·R²·(Ω·R)²·R
 *
 * λ_c = V_climb / (ΩR) and μ = V_inplane / (ΩR) (advance ratio). The inflow equation is solved
 * by a few fixed-point steps each call, so forward flight (μ > 0) lowers the induced inflow and
 * the rotor lifts more for the same pitch: translational lift. For μ = 0 and no climb it is the
 * hover result λ_i = √(C_T / 2).
 *
 * Cyclic: the swashplate tilts the blade pitch once per turn, and the disc tilts after it (a
 * flybarless head with its 90° phase lag taken out by the linkage). The disc's tilt β relative to
 * the shaft follows the cyclic command with the flapping time constant τ_β = 16 / (γ·Ω) (γ the
 * Lock number), and lags the shaft when the body rotates: β_rate = −16·ω / (γ·Ω), the rotor's
 * gyroscopic stiffness, which damps the body's pitch and roll. Thrust acts along the tilted disc
 * normal, and the hub springs add a moment K_β·β.
 *
 * Rotor speed follows the motor through the gears with a first-order lag τ (head and drive-train
 * inertia), as a governor-held head speed does.
 *
 * Known limits: uniform inflow (no tip losses, no twist, no inflow skew in forward flight), no
 * blade stall or compressibility, no flapping back with forward speed (no "blowback"), no vortex
 * ring state or autorotation, head speed does not droop under load (an ideal governor), no
 * gyroscopic precession of the rotor on the body beyond the disc-lag damping, no ground effect.
 */

/** Gear ratio of a 450 heli's main gear to its pinion (150 : 13). */
export const MAIN_GEAR_RATIO = 150 / 13;
/** Tail rotor speed / main rotor speed on a 450 heli's torque tube drive. */
export const TAIL_GEAR_RATIO = 4.5;

export interface RotorHeadConstants {
  radius: number;
  /** Solidity σ. */
  sigma: number;
  /** Blade lift-curve slope, per radian. */
  a: number;
  cd0: number;
  tau: number;
  lock: number;
  hubStiffness: number;
  collective: [number, number];
  cyclic: number;
}

export function rotorHeadConstants(p: RotorHeadParams): RotorHeadConstants {
  return {
    radius: p.radius,
    sigma: (p.blades * p.chord) / (Math.PI * p.radius),
    a: p.liftSlope ?? 5.7,
    cd0: p.cd0 ?? 0.011,
    tau: p.tau ?? 0.5,
    lock: p.lock ?? 3,
    hubStiffness: p.hubStiffness ?? 0,
    collective: p.collective,
    cyclic: p.cyclic ?? 0,
  };
}

export interface RotorHeadForce {
  /** Thrust along the disc normal, N (negative pitch pushes the other way). */
  thrust: number;
  /** Shaft torque the rotor needs, N·m (the frame feels it the other way round). */
  torque: number;
  /** Shaft power, W. */
  power: number;
  /** Total inflow ratio λ. */
  inflow: number;
  ct: number;
}

/**
 * Thrust and torque at rotor speed `omega` (rad/s) with collective `theta0` (radians), air
 * flowing `climb` m/s through the disc against the thrust (a climb), `inPlane` m/s across it.
 */
export function rotorHeadForce(
  c: RotorHeadConstants,
  omega: number,
  theta0: number,
  climb = 0,
  inPlane = 0,
  rho = 1.225,
): RotorHeadForce {
  const tip = omega * c.radius;
  if (tip < 1e-3) return { thrust: 0, torque: 0, power: 0, inflow: 0, ct: 0 };
  const lc = climb / tip;
  const mu = Math.abs(inPlane) / tip;
  const k = (c.sigma * c.a) / 2;
  // Newton-Raphson on f(λ) = λ − λ_c − C_T(λ) / (2√(μ² + λ²)) (Leishman eq. 3.92), kept inside
  // a bracket and bisecting when a step leaves it: near zero collective f' can fall toward 0 and
  // a bare Newton step jumps to a wrong λ. |C_T| < 0.1, so f(λ_c − 1) < 0 < f(λ_c + 1). The 1e-6
  // keeps it smooth through λ = 0.
  const ctOf = (lam: number) => k * (theta0 / 3 - lam / 2);
  let lo = lc - 1,
    hi = lc + 1;
  const ct0 = ctOf(lc);
  let lam = lc + Math.sign(ct0) * Math.sqrt(Math.abs(ct0) / 2);
  for (let i = 0; i < 60; i++) {
    const s2 = mu * mu + lam * lam + 1e-6;
    const sq = Math.sqrt(s2);
    const ct = ctOf(lam);
    const f = lam - lc - ct / (2 * sq);
    if (f < 0) lo = lam;
    else hi = lam;
    const df = 1 + k / (4 * sq) + (ct * lam) / (2 * s2 * sq);
    let next = lam - f / df;
    if (!(next > lo && next < hi)) next = (lo + hi) / 2;
    if (Math.abs(next - lam) < 1e-10) {
      lam = next;
      break;
    }
    lam = next;
  }
  const ct = ctOf(lam);
  const area = Math.PI * c.radius * c.radius;
  const q = rho * area * tip * tip;
  const cq = ct * lam + (c.sigma * c.cd0) / 8;
  const torque = cq * q * c.radius;
  return { thrust: ct * q, torque, power: torque * omega, inflow: lam, ct };
}

/** The flapping time constant τ_β = 16 / (γ·Ω), s. */
export const flapTau = (c: RotorHeadConstants, omega: number) =>
  omega > 1 ? 16 / (c.lock * omega) : Infinity;

/**
 * Disc tilt after `dt`: it moves toward the cyclic command `cmd` (radians) with τ_β, and the
 * body's rotation rate `rate` (rad/s, same axis) leaves it behind by −τ_β·rate. Solved exactly
 * for the step.
 */
export function flapStep(
  c: RotorHeadConstants,
  omega: number,
  tilt: number,
  cmd: number,
  rate: number,
  dt: number,
): number {
  const tb = flapTau(c, omega);
  if (!Number.isFinite(tb)) return 0;
  const target = cmd - tb * rate;
  return target + (tilt - target) * Math.exp(-dt / tb);
}

/** Rotor speed after `dt` toward `target` (first-order lag). */
export function headSpeedStep(c: RotorHeadConstants, w: number, target: number, dt: number) {
  return w + (target - w) * (1 - Math.exp(-dt / c.tau));
}
