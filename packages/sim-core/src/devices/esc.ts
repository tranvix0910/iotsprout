import type { ArduinoPin } from "../avr/pins";
import type { ModelRunner } from "./runner";
import { PulseMeter } from "./pulse";

/** What the ESC is doing. */
export type EscState = "no-signal" | "disarmed" | "calibrate-high" | "calibrate-low" | "armed";

/** Signals shorter or longer than this are not RC pulses and are ignored, µs. */
const VALID_US: [number, number] = [800, 2200];
/** Time at low throttle (within LOW_BAND of the minimum) that arms the ESC, ms. */
export const ESC_ARM_MS = 1000;
/** Time at full throttle after power-up that enters calibration, and then stores the maximum, ms. */
export const ESC_CAL_MS = 2000;
/** A signal gap this long cuts the motor and disarms (failsafe), ms. */
export const ESC_FAILSAFE_MS = 250;
/** Fraction of the range above the minimum that counts as "throttle low". */
const LOW_BAND = 0.05;
/** Fraction of the range above the minimum that counts as "throttle high" at power-up. */
const HIGH_BAND = 0.8;
/** How much the pulse may wander while a calibration point is held, µs. */
const STEADY_US = 20;

/**
 * A hobby brushless ESC (electronic speed controller) as a learner meets it: a servo-style
 * signal of 1000–2000 µs every 2.5–20 ms sets the throttle from 0 to 100 %. Behaviour follows
 * the usual hobby ESC manuals (for example Hobbywing's and the BLHeli_S user manual's
 * descriptions; no firmware code was used):
 *
 * - Arming: after power-up the ESC ignores the throttle until it has seen low throttle for
 *   ESC_ARM_MS, so a motor never starts by surprise. Then it is armed.
 * - Throttle calibration: if the first signal after power-up is high (above 80 % of the
 *   range) and stays steady for ESC_CAL_MS, its width becomes the new maximum. The ESC then
 *   waits for the signal to drop and stay steady for ESC_ARM_MS: that width becomes the new
 *   minimum and the ESC arms. The range is kept until power-off (the model forgets it on reset).
 * - Failsafe: no valid pulse for ESC_FAILSAFE_MS cuts the motor and disarms. Arming again needs
 *   low throttle again.
 *
 * `throttle` is 0–1 once armed and 0 otherwise. How fast the motor reaches the matching speed
 * (its time constant) is the world's brushless motor model (packages/world forces/bldc.ts).
 *
 * Known limits: no beeps (they are reported as `state` changes instead), no programming menus,
 * no braking or reverse (3D) modes, no current or temperature protection, no low-voltage cutoff;
 * oneshot/DShot protocols are not read.
 */
export class Esc {
  state: EscState = "no-signal";
  /** Calibrated pulse range, µs. */
  minUs: number;
  maxUs: number;
  private since = 0;
  private held = NaN;
  /** Calibration is only offered to the very first signal after power-up. */
  private first = true;
  readonly pulses: PulseMeter;

  constructor(
    private readonly runner: ModelRunner,
    pin: ArduinoPin | undefined,
    /** Whether the ESC has battery power; without it nothing happens. */
    private readonly powered = true,
    range: [number, number] = [1000, 2000],
  ) {
    [this.minUs, this.maxUs] = range;
    this.pulses = new PulseMeter(runner, pin);
    this.pulses.onPulse((w) => this.pulse(w));
  }

  private get now(): number {
    return this.runner.millis;
  }

  private enter(state: EscState): void {
    this.state = state;
    this.since = this.now;
  }

  private pulse(w: number): void {
    if (!this.powered || w < VALID_US[0] || w > VALID_US[1]) return;
    const range = this.maxUs - this.minUs;
    const low = w <= this.minUs + LOW_BAND * range;
    switch (this.state) {
      case "no-signal":
        if (this.first && w >= this.minUs + HIGH_BAND * range) {
          this.held = w;
          this.enter("calibrate-high");
        } else this.enter("disarmed");
        this.first = false;
        return this.pulse(w);
      case "disarmed":
        if (!low) this.since = this.now;
        else if (this.now - this.since >= ESC_ARM_MS) this.enter("armed");
        return;
      case "calibrate-high":
        if (Math.abs(w - this.held) > STEADY_US) {
          // Not a calibration after all: treat it as an ordinary start.
          this.enter("disarmed");
          return;
        }
        if (this.now - this.since >= ESC_CAL_MS) {
          this.maxUs = w;
          this.held = w;
          this.enter("calibrate-low");
        }
        return;
      case "calibrate-low":
        if (Math.abs(w - this.held) > STEADY_US) {
          this.held = w;
          this.since = this.now;
        } else if (this.held < this.maxUs - 200 && this.now - this.since >= ESC_ARM_MS) {
          this.minUs = w;
          this.enter("armed");
        }
        return;
      case "armed":
        return;
    }
  }

  /** Throttle 0–1 the motor is driven at right now. */
  get throttle(): number {
    if (this.state !== "no-signal" && this.pulses.sinceMs > ESC_FAILSAFE_MS) {
      this.state = "no-signal";
      return 0;
    }
    if (this.state !== "armed") return 0;
    const t = (this.pulses.width - this.minUs) / (this.maxUs - this.minUs);
    return Math.min(1, Math.max(0, t));
  }
}
