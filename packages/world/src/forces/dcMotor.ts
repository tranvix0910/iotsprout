import type { DcMotorParams } from "@iotsprout/robot";

/**
 * A permanent-magnet DC motor (with its gearbox lumped in) from the four datasheet numbers.
 * The steady-state equations (any motor textbook, e.g. Hughes, "Electric Motors and Drives"):
 *
 *   back-EMF constant  k_e = V_rated / ω_noLoad      (V·s/rad)
 *   torque constant    k_t = τ_stall / I_stall        (N·m/A)
 *   winding resistance R   = V_rated / I_stall        (Ω)
 *   current            I   = (V − k_e·ω) / R
 *   torque             τ   = k_t · I = k_t·(V − k_e·ω) / R
 *
 * With V = duty·V_supply this is the line from (0, τ_stall) to (ω_noLoad, 0) at rated voltage,
 * shifted in proportion to the applied voltage. The torque is the same as a viscous drive
 * τ = b·(ω₀ − ω) with b = k_t·k_e/R and ω₀ = V/k_e, which is how the world applies it: as the
 * damping of a velocity motor on the wheel joint, so Rapier solves it implicitly and the 1 ms
 * step stays stable even for light wheels.
 *
 * Known limits: PWM is averaged (duty only, no current ripple); winding inductance, friction and
 * gear backlash are ignored, so a free motor reaches exactly ω₀; k_t and k_e are taken from
 * different datasheet points, so a datasheet with gearbox losses gives k_t·I ≠ k_e·ω power
 * balance; braking at duty 0 acts as a shorted winding (slow decay), not a coasting motor;
 * current fed back into the supply (regeneration) is ignored. The supply current (supplyCurrent)
 * assumes an ideal H-bridge: no switching or diode losses, and the winding current is smooth.
 */
export interface DcMotorConstants {
  ratedVolts: number;
  ke: number;
  kt: number;
  resistance: number;
}

export function dcMotorConstants(p: DcMotorParams): DcMotorConstants {
  return {
    ratedVolts: p.ratedVolts,
    ke: p.ratedVolts / p.noLoadSpeed,
    kt: p.stallTorque / p.stallCurrent,
    resistance: p.ratedVolts / p.stallCurrent,
  };
}

export interface DcMotorState {
  /** Shaft torque, N·m. */
  torque: number;
  /** Winding current, A (negative while the shaft is driven faster than the voltage allows). */
  current: number;
}

/** Torque and current at applied voltage `volts` (sign gives direction) and shaft speed `omega`. */
export function dcMotor(c: DcMotorConstants, volts: number, omega: number): DcMotorState {
  const current = (volts - c.ke * omega) / c.resistance;
  return { torque: c.kt * current, current };
}

/** The viscous form used by the joint motor: target speed ω₀ and damping b. */
export function dcMotorDrive(
  c: DcMotorConstants,
  volts: number,
): { target: number; damping: number } {
  return { target: volts / c.ke, damping: (c.kt * c.ke) / c.resistance };
}

/**
 * Current an H-bridge draws from the supply for winding current `winding` at signed `duty`.
 * Under PWM the supply only conducts during the on-time, so I_supply = |duty|·I_w (input power
 * |duty|·V·I_w equals the winding's average V·I_w); during the off-time, and at duty 0 (brake),
 * the winding current circulates inside the bridge. Current pushed back (I_w against the
 * applied voltage) would be regeneration and is counted as 0.
 */
export function supplyCurrent(winding: number, duty: number): number {
  return Math.max(0, Math.sign(duty) * winding) * Math.abs(duty);
}
