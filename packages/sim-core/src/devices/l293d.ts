import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";
import type { PinSource } from "./sevenSegment";

/** Inputs of one half of the chip: an enable and the two drivers it gates. */
export interface L293dBridgePins {
  en?: PinSource;
  inA?: PinSource;
  inB?: PinSource;
}

/** Level of a driver output: HIGH, LOW or off (high impedance). */
export type DriverOutput = 1 | 0 | "z";

/**
 * A TI L293D quadruple half-H driver turning two DC motors, one between 1Y and 2Y and one
 * between 3Y and 4Y. Each output follows its input A while its enable is HIGH and is off (high
 * impedance) while it is LOW (datasheet function table). A motor turns while its two outputs
 * differ: forward with 1Y HIGH and 2Y LOW, backward the other way, braked when both are the
 * same, coasting when either is off. Its speed is the average drive over time, so PWM on an
 * enable or an input gives the duty cycle's fraction of full speed. Without motor supply
 * (VCC2) or logic supply (VCC1) the motors stay still. Unwired inputs read LOW.
 */
export class L293d {
  /** Signed integral of drive (−1…1) over simulated ms, per motor, since the last read. */
  private drive = [0, 0];
  private since: number;
  private last: number;
  private levels = new Map<ArduinoPin, boolean>();
  private listeners: (() => void)[] = [];
  /** Motor shaft angles in degrees, from the speed history. */
  readonly angles = [0, 0];
  /** Average speed (−1…1) of each motor over the last window read. */
  readonly speeds = [0, 0];

  constructor(
    private readonly runner: ModelRunner,
    private readonly bridges: [L293dBridgePins, L293dBridgePins],
    private readonly powered = true,
    /** Full-speed motor rpm, for the shaft angle drawn on the canvas. */
    readonly rpm = 120,
  ) {
    this.since = this.last = runner.millis;
    const watched = new Set<ArduinoPin>();
    for (const b of bridges)
      for (const p of [b.en, b.inA, b.inB])
        if (p && p !== "high" && p !== "low") {
          watched.add(p);
          this.levels.set(p, runner.isOutput(p) && runner.readPin(p));
        }
    // onArduinoPin reports timer-driven PWM edges too, so analogWrite duty is followed.
    runner.onArduinoPin((p, high) => {
      if (!watched.has(p)) return;
      this.advance();
      this.levels.set(p, high);
      for (const fn of this.listeners) fn();
    });
  }

  private level(p: PinSource | undefined): boolean {
    if (p === "high" || p === "low") return p === "high";
    return p !== undefined && this.isOutput(p) && !!this.levels.get(p);
  }

  private isOutput(p: ArduinoPin): boolean {
    return this.runner.isOutput(p);
  }

  /** Outputs 1Y–4Y right now. */
  outputs(): DriverOutput[] {
    return this.bridges.flatMap((b) => {
      const en = this.level(b.en);
      const y = (p: PinSource | undefined): DriverOutput => (en ? (this.level(p) ? 1 : 0) : "z");
      return [y(b.inA), y(b.inB)];
    });
  }

  /** Output `n` (1Y–4Y), off without motor supply: what a motor part wired to it sees. */
  output(n: number): DriverOutput | undefined {
    return this.powered ? this.outputs()[n - 1] : "z";
  }

  /** Called after any input changes, once the outputs follow it. */
  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  /** Drive of each motor right now: +1 forward, −1 backward, 0 braked or coasting. */
  private drives(): [number, number] {
    if (!this.powered) return [0, 0];
    const y = this.outputs();
    const motor = (a: DriverOutput, b: DriverOutput) => (a === "z" || b === "z" ? 0 : a - b);
    return [motor(y[0]!, y[1]!), motor(y[2]!, y[3]!)];
  }

  private advance(): void {
    const now = this.runner.millis;
    const dt = now - this.last;
    if (dt <= 0) return;
    const d = this.drives();
    for (let m = 0; m < 2; m++) {
      this.drive[m]! += d[m]! * dt;
      this.angles[m] = (((this.angles[m]! + d[m]! * this.rpm * 0.006 * dt) % 360) + 360) % 360;
    }
    this.last = now;
  }

  /** Average speed (−1…1) of each motor since the previous call; also updates `speeds`. */
  sample(): [number, number] {
    this.advance();
    const window = this.last - this.since;
    for (let m = 0; m < 2; m++) {
      this.speeds[m] = window > 0 ? this.drive[m]! / window : this.drives()[m]!;
      this.drive[m] = 0;
    }
    this.since = this.last;
    return [this.speeds[0]!, this.speeds[1]!];
  }
}
