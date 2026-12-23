import { STEP_S, type WorldPlugin } from "../world";

/**
 * A brushless outrunner motor with a propeller behind a hobby ESC. The ESC sets the motor's
 * average voltage to throttle × supply, and an unloaded BLDC turns at Kv × volts (Kv in rpm per
 * volt, the datasheet's speed constant). With a propeller the speed reaches less than that and
 * gets there with a lag: the motor and propeller are a first-order system
 *
 *   dω/dt = (ω_target − ω) / τ,     ω_target = throttle · Kv · V · loadFactor
 *
 * with τ the mechanical time constant (20–50 ms for 5" quadcopter motors with props; measured
 * step responses in the drone literature, e.g. Bangura & Mahony, "Nonlinear dynamic modeling for
 * high performance control of a quadrotor", ACRA 2012). `loadFactor` (about 0.7–0.85 with a
 * matched prop) is the fraction of the no-load speed reached under load.
 *
 * The step is solved exactly for a constant target over dt (ω += (target − ω)(1 − e^(−dt/τ))),
 * so it is stable at any step size.
 *
 * Known limits: a single time constant for spin-up and spin-down (real ESCs brake actively, so
 * spin-down is often faster); no current limit, no motor heating, no ESC timing or desync; the
 * load factor does not change with the propeller's speed (thrust and torque, k_T ω² and k_Q ω²,
 * belong to the rotor model of T15.21).
 */
export interface BldcParams {
  /** Speed constant, rpm per volt. */
  kv: number;
  /** Mechanical time constant with the propeller fitted, seconds. */
  tau: number;
  /** Fraction of the no-load speed reached under the propeller's load, 0–1. */
  loadFactor: number;
}

/** A 2306 2300 Kv quadcopter motor with a 5" propeller: τ ≈ 30 ms, ~80 % of no-load speed. */
export const BLDC_2306_2300KV: BldcParams = { kv: 2300, tau: 0.03, loadFactor: 0.8 };
/** An A2212 1000 Kv motor (the classic F450 frame) with a 10" propeller: τ ≈ 50 ms. */
export const BLDC_A2212_1000KV: BldcParams = { kv: 1000, tau: 0.05, loadFactor: 0.8 };

/** Steady-state speed in rpm at a throttle (0–1) and supply voltage. */
export function bldcTargetRpm(p: BldcParams, throttle: number, volts: number): number {
  return Math.min(1, Math.max(0, throttle)) * p.kv * volts * p.loadFactor;
}

/** Speed after `dt` seconds toward `target`, both rpm. */
export function bldcStep(p: BldcParams, rpm: number, target: number, dt: number): number {
  return rpm + (target - rpm) * (1 - Math.exp(-dt / p.tau));
}

/**
 * Spins a brushless motor from an ESC throttle: input `input` is the throttle 0–1 (from the
 * actuator bridge). The supply is the robot's battery when it has one, else `volts`.
 * `state.rpm` is the rotor speed. Thrust and torque on the airframe are the rotor model's job
 * (T15.21); this plugin only gives the speed.
 */
export function bldcPlugin(input: string, params: BldcParams, volts = 11.1) {
  const state = { rpm: 0 };
  const plugin: WorldPlugin = {
    name: `bldc:${input}`,
    beforeStep(w) {
      const supply = w.battery?.voltage() ?? volts;
      state.rpm = bldcStep(
        params,
        state.rpm,
        bldcTargetRpm(params, w.input(input), supply),
        STEP_S,
      );
    },
  };
  return { plugin, state };
}
