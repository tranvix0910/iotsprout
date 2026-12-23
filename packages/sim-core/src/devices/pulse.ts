import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ArduinoPin } from "../avr/pins";
import type { ModelRunner } from "./runner";

const CYCLES_PER_US = CLOCK_HZ / 1e6;

/**
 * Measures the HIGH pulses on a pin, as an RC servo or an ESC reads its signal wire: the width
 * of the last complete pulse in µs and the time since it started. Edges are timed in CPU cycles,
 * so the width is exact to the instruction that wrote the pin (Servo.h jitters a few µs from
 * interrupt latency, as on real hardware).
 */
export class PulseMeter {
  /** Width of the last complete HIGH pulse in µs, NaN before the first one. */
  width = NaN;
  /** Pulses measured so far. */
  count = 0;
  private rise = -1;
  private lastRise = -Infinity;
  private readonly listeners: ((widthUs: number) => void)[] = [];

  constructor(
    private readonly runner: ModelRunner,
    private readonly pin: ArduinoPin | undefined,
  ) {
    if (!pin) return;
    runner.onArduinoPin((p, high) => {
      if (p !== pin) return;
      const now = runner.cpu.cycles;
      if (high) {
        this.rise = now;
        this.lastRise = now;
      } else if (this.rise >= 0) {
        this.width = (now - this.rise) / CYCLES_PER_US;
        this.rise = -1;
        this.count++;
        for (const fn of this.listeners) fn(this.width);
      }
    });
  }

  /** Called at the end of every pulse with its width in µs. */
  onPulse(fn: (widthUs: number) => void): void {
    this.listeners.push(fn);
  }

  /** Simulated ms since the last pulse began (Infinity if none has). */
  get sinceMs(): number {
    return ((this.runner.cpu.cycles - this.lastRise) / CYCLES_PER_US) * 1e-3;
  }
}

/**
 * The signal side of a hobby RC servo (SG90, MG90S, MG996R): it reads the pulse width on its
 * signal wire, normally every 20 ms. The angle and how fast the horn gets there depend on the
 * servo's mechanics, so they are the world's job (packages/world forces/servo.ts); on the canvas
 * the wokwi servo drawing maps the width with Servo.h's 544–2400 µs range.
 *
 * Known limits: a signal that stops leaves the last width in place (the world holds the angle;
 * analog servos go limp instead); pulses outside 500–2500 µs are reported as they are and
 * clamped by the servo model.
 */
export class ServoSignal {
  readonly pulses: PulseMeter;

  constructor(runner: ModelRunner, pin: ArduinoPin | undefined) {
    this.pulses = new PulseMeter(runner, pin);
  }

  /** The last pulse width in µs (NaN before the first pulse). */
  get pulseUs(): number {
    return this.pulses.width;
  }
}
