import type { ArduinoPin } from "../avr/pins";
import type { ModelRunner } from "./runner";
import type { PinSource } from "./sevenSegment";

/** Level of a driver output: HIGH, LOW or off (high impedance). */
export type DriverOutput = 1 | 0 | "z";

/** Drive of a motor between two outputs: +1 forward, −1 backward, 0 braked or coasting. */
export const motorDrive = (a: DriverOutput, b: DriverOutput): number =>
  a === "z" || b === "z" ? 0 : a - b;

/**
 * Averages of piecewise-constant signals (a motor drive of −1…1) over simulated time. Call
 * `advance()` just before the signals change, so the time since the last change counts at the
 * old values. Each reader gets its own meter: the canvas samples every 100 ms for its drawing,
 * the 3D world (packages/world) every 1 ms for the motor's applied voltage. The meters only
 * measure the electrical drive; how fast a motor turns is the motor model's business.
 */
export class DriveMeters {
  private readonly meters: {
    value: () => number;
    integral: number;
    last: number;
    since: number;
  }[] = [];

  constructor(private readonly clock: { readonly millis: number }) {}

  /** A new meter of `value`. The sampler returns the average since its previous call. */
  meter(value: () => number): () => number {
    const now = this.clock.millis;
    const m = { value, integral: 0, last: now, since: now };
    this.meters.push(m);
    return () => {
      this.advanceOne(m);
      const window = m.last - m.since;
      const avg = window > 0 ? m.integral / window : value();
      m.integral = 0;
      m.since = m.last;
      return avg;
    };
  }

  advance(): void {
    for (const m of this.meters) this.advanceOne(m);
  }

  private advanceOne(m: (typeof this.meters)[number]): void {
    const now = this.clock.millis;
    const dt = now - m.last;
    if (dt <= 0) return;
    m.integral += m.value() * dt;
    m.last = now;
  }
}

/**
 * Input pins of a driver chip, with each pin's level latched from its last edge. `before` runs
 * just before a watched pin changes (while `level` still gives the old value) and `after` just
 * after, so meters count the time up to an edge at the old drive. Unwired pins and pins the
 * sketch has not made outputs read `fallback` (LOW for chips with input pull-downs).
 */
export class LatchedPins {
  private readonly levels = new Map<ArduinoPin, boolean>();

  constructor(
    private readonly runner: ModelRunner,
    pins: (PinSource | undefined)[],
    before: () => void,
    after: () => void,
  ) {
    const watched = new Set<ArduinoPin>();
    for (const p of pins)
      if (p && p !== "high" && p !== "low") {
        watched.add(p);
        this.levels.set(p, runner.isOutput(p) && runner.readPin(p));
      }
    // onArduinoPin reports timer-driven PWM edges too, so analogWrite duty is followed.
    runner.onArduinoPin((p, high) => {
      if (!watched.has(p)) return;
      before();
      this.levels.set(p, high);
      after();
    });
  }

  level(p: PinSource | undefined, fallback = false): boolean {
    if (p === "high" || p === "low") return p === "high";
    if (p === undefined || !this.runner.isOutput(p)) return fallback;
    return !!this.levels.get(p);
  }
}
