import type { BrushlessParams, PropParams } from "@iotsprout/robot";

/**
 * A propeller on a brushless motor behind an ESC: the force model of every multirotor (D1–D7,
 * D12). Per rotor, every 1 ms step:
 *
 *   ω_target = throttle · Kv · V_battery · loadFactor          (rad/s; bldc.ts)
 *   dω/dt    = (ω_target − ω) / τ                              (motor lag, τ ≈ 30–50 ms)
 *   T        = k_T · ω² · (1 − J / J₀) · GE(z),   k_T = C_T ρ D⁴ / (2π)²
 *   Q        = k_Q · ω²,                          k_Q = C_P ρ D⁵ / (2π)³
 *   I        = Q · ω / (η · V)                    (battery current, η ≈ 0.8)
 *
 * T and Q come from the static propeller coefficients (McCormick, "Aerodynamics, Aeronautics
 * and Flight Mechanics", ch. 6: T = C_T ρ n² D⁴, P = C_P ρ n³ D⁵, n = ω / 2π, Q = P / ω).
 *
 * - Advance ratio: thrust falls linearly as air flows through the disc along the thrust (a
 *   climb), J = V_axial / (n D), and is zero at J₀ = pitch / D, where the blade meets the air
 *   at zero angle of attack (the linear C_T(J) of propeller charts). Descending raises it.
 * - Ground effect (Cheeseman and Bennett, 1955, from the image method): close to the floor,
 *   T_IGE / T_OGE = 1 / (1 − (R / 4z)²) for a rotor of radius R at height z, capped at z = R/2.
 * - Rotor drag: a spinning rotor moving sideways through the air is pushed back with a force
 *   proportional to its thrust and to the in-plane air speed, D = λ · T · v⊥ (blade flapping
 *   and induced drag; Mahony, Kumar and Corke, "Multirotor Aerial Vehicles", IEEE RAM 2012).
 *
 * The yaw reaction: a rotor spinning one way twists the frame the other way with Q. A prop
 * marked counter-clockwise (seen from above) twists the frame clockwise, and so on. The twist
 * goes to the robot's root body (flight.ts), even for a rotor on a servo-tilted mount, since
 * stiff servos pass it straight through.
 *
 * Known limits: static C_T and C_P (no Reynolds number effects), the advance-ratio term uses
 * only the axial air speed, no vortex ring state in a fast descent (thrust is capped at 1.5 ×
 * the hover value instead), no gyroscopic precession of the props, no current limit or ESC
 * desync, one time constant for spin-up and spin-down, ground effect only over the floor (not
 * over obstacles), and no rotor-rotor interference.
 */

/** Air density at sea level, ISA, kg/m³. */
export const RHO = 1.225;
/** Fraction of the no-load speed a matched prop reaches at full throttle (bldc.ts). */
export const ROTOR_LOAD_FACTOR = 0.8;
/** Motor plus ESC efficiency from battery to shaft. */
export const ROTOR_EFFICIENCY = 0.8;
/** Rotor drag coefficient λ in D = λ T v⊥, s/m (≈ 0.05 for small multirotors). */
export const ROTOR_DRAG = 0.05;
/**
 * Motor time constant with its prop, s: bigger props are slower. 0.02 s + 0.118 s per metre of
 * diameter gives ≈ 30 ms for a 3" prop, 35 ms for 5" and 50 ms for 10", in the range of measured
 * step responses (Bangura and Mahony, ACRA 2012; bldc.ts).
 */
export const rotorTau = (diameter: number) => 0.02 + 0.118 * diameter;

export interface RotorConstants {
  /** Thrust per ω², N·s². */
  kT: number;
  /** Shaft torque per ω², N·m·s². */
  kQ: number;
  /** No-load speed per volt, rad/s/V. */
  kv: number;
  /** Time constant, s. */
  tau: number;
  /** Radius, m. */
  radius: number;
  /** Zero-thrust advance ratio (pitch / diameter). */
  j0: number;
  diameter: number;
}

export function rotorConstants(
  motor: BrushlessParams & { tau?: number },
  prop: PropParams,
  rho = RHO,
): RotorConstants {
  const twoPi = 2 * Math.PI;
  return {
    kT: (prop.ct * rho * prop.diameter ** 4) / twoPi ** 2,
    kQ: (prop.cp * rho * prop.diameter ** 5) / twoPi ** 3,
    kv: (motor.kv * twoPi) / 60,
    tau: motor.tau ?? rotorTau(prop.diameter),
    radius: prop.diameter / 2,
    j0: prop.pitch / prop.diameter,
    diameter: prop.diameter,
  };
}

/** Steady speed at a throttle (0–1) and supply voltage, rad/s. */
export function rotorTargetSpeed(c: RotorConstants, throttle: number, volts: number): number {
  return Math.min(1, Math.max(0, throttle)) * c.kv * volts * ROTOR_LOAD_FACTOR;
}

/** Speed after `dt` toward `target` (first-order lag, solved exactly). */
export function rotorSpeedStep(c: RotorConstants, w: number, target: number, dt: number): number {
  return w + (target - w) * (1 - Math.exp(-dt / c.tau));
}

/** Ground-effect thrust factor at rotor height `z` above the floor (Cheeseman-Bennett). */
export function groundEffect(radius: number, z: number): number {
  const h = Math.max(z, radius / 2);
  return 1 / (1 - (radius / (4 * h)) ** 2);
}

/**
 * Thrust at speed `w` (rad/s) with `axial` m/s of air flowing through the disc along the
 * thrust direction (positive in a climb) and the rotor `height` m above the floor.
 */
export function rotorThrust(c: RotorConstants, w: number, axial = 0, height = Infinity): number {
  if (w <= 0) return 0;
  const n = w / (2 * Math.PI);
  const j = axial / (n * c.diameter);
  const advance = Math.min(1.5, Math.max(0, 1 - j / c.j0));
  return c.kT * w * w * advance * groundEffect(c.radius, height);
}

/** Shaft torque at speed `w`, N·m (the frame feels it the other way round). */
export function rotorTorque(c: RotorConstants, w: number): number {
  return c.kQ * w * w;
}

/** Battery current of one rotor at speed `w` and supply `volts`, A. */
export function rotorCurrent(c: RotorConstants, w: number, volts: number): number {
  return volts > 0 ? (c.kQ * w ** 3) / (ROTOR_EFFICIENCY * volts) : 0;
}
