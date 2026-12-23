import type { ModelRunner } from "./runner";
import type { PinSource } from "./sevenSegment";
import { DriveMeters, LatchedPins, motorDrive, type DriverOutput } from "./hbridge";

export type { DriverOutput } from "./hbridge";

/** Inputs of one half of the chip: an enable and the two drivers it gates. */
export interface L293dBridgePins {
  en?: PinSource;
  inA?: PinSource;
  inB?: PinSource;
}

/**
 * A TI L293D quadruple half-H driver (also the core of the L298N module) with two motors, one
 * between 1Y and 2Y and one between 3Y and 4Y. Each output follows its input A while its
 * enable is HIGH and is off (high impedance) while it is LOW (datasheet function table). A
 * motor is driven forward with 1Y HIGH and 2Y LOW, backward the other way, braked when both
 * are the same, coasting when either is off. Without motor supply (VCC2) or logic supply
 * (VCC1) the outputs are off. Unwired inputs read LOW.
 *
 * The chip only reports its outputs and the drive (−1…1) of each motor. `meter(m)` averages
 * the drive over time, so PWM on an enable or an input gives the duty cycle; the motor's speed
 * comes from a motor model (sim-core DcMotor on the canvas, packages/world dcMotor in 3D).
 */
export class L293d {
  private readonly meters: DriveMeters;
  private readonly pins: LatchedPins;
  private readonly listeners: (() => void)[] = [];
  private readonly sampler: (() => number)[];

  constructor(
    runner: ModelRunner,
    private readonly bridges: [L293dBridgePins, L293dBridgePins],
    private readonly powered = true,
  ) {
    this.meters = new DriveMeters(runner);
    this.pins = new LatchedPins(
      runner,
      bridges.flatMap((b) => [b.en, b.inA, b.inB]),
      () => this.meters.advance(),
      () => this.listeners.forEach((fn) => fn()),
    );
    this.sampler = [this.meter(0), this.meter(1)];
  }

  /** Outputs 1Y–4Y right now. */
  outputs(): DriverOutput[] {
    return this.bridges.flatMap((b) => {
      const en = this.powered && this.pins.level(b.en);
      const y = (p: PinSource | undefined): DriverOutput =>
        en ? (this.pins.level(p) ? 1 : 0) : "z";
      return [y(b.inA), y(b.inB)];
    });
  }

  /** Output `n` (1Y–4Y): what a motor part wired to it sees. */
  output(n: number): DriverOutput | undefined {
    return this.outputs()[n - 1];
  }

  /** Called after any input changes, once the outputs follow it. */
  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  /** Drive of motor `m` (0 or 1) right now: +1 forward, −1 backward, 0 braked or coasting. */
  drive(m: number): number {
    const y = this.outputs();
    return motorDrive(y[2 * m]!, y[2 * m + 1]!);
  }

  /** A new meter of motor `m`'s drive: each call returns the average since the previous one. */
  meter(m: number): () => number {
    return this.meters.meter(() => this.drive(m));
  }

  /** Average drive (−1…1) of each motor since the previous call. */
  sample(): [number, number] {
    return [this.sampler[0]!(), this.sampler[1]!()];
  }
}
