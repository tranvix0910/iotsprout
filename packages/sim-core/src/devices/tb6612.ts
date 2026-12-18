import type { ModelRunner } from "./runner";
import type { PinSource } from "./sevenSegment";
import { DriveMeters, LatchedPins, motorDrive, type DriverOutput } from "./hbridge";

/** Inputs of one TB6612FNG channel (A or B). */
export interface Tb6612Channel {
  in1?: PinSource;
  in2?: PinSource;
  pwm?: PinSource;
}

/**
 * Outputs O1, O2 of one channel for its inputs (Toshiba TB6612FNG datasheet, H-SW control
 * function): standby turns both off; IN1 = IN2 = H is a short brake; IN1 = IN2 = L is stop
 * (outputs off, the motor coasts); otherwise PWM H drives (IN1 H: O1 H, O2 L, "CW"; IN2 H: the
 * reverse, "CCW") and PWM L is a short brake.
 */
export function tb6612Outputs(
  in1: boolean,
  in2: boolean,
  pwm: boolean,
  standby: boolean,
): [DriverOutput, DriverOutput] {
  if (standby || (!in1 && !in2)) return ["z", "z"];
  if ((in1 && in2) || !pwm) return [0, 0];
  return in1 ? [1, 0] : [0, 1];
}

/**
 * A Toshiba TB6612FNG dual MOSFET H-bridge (the SparkFun and Pololu breakouts), driving motor A
 * between AO1 and AO2 and motor B between BO1 and BO2. STBY LOW puts both channels in standby.
 * The chip has 200 kΩ pull-downs on IN1, IN2, PWM and STBY, so unwired inputs read LOW. VM (the
 * motor supply, 2.5–13.5 V) and VCC (logic, 2.7–5.5 V) must both be present.
 *
 * PWM on the PWM pin alternates drive and short brake, so the average drive is the duty cycle,
 * as on the L293D. The MOSFETs drop far less than the L293D's bipolar outputs; the motor model
 * sees the full supply in both cases.
 */
export class Tb6612 {
  private readonly meters: DriveMeters;
  private readonly pins: LatchedPins;
  private readonly listeners: (() => void)[] = [];
  private readonly sampler: (() => number)[];

  constructor(
    runner: ModelRunner,
    private readonly channels: [Tb6612Channel, Tb6612Channel],
    private readonly stby: PinSource | undefined,
    private readonly powered = true,
  ) {
    this.meters = new DriveMeters(runner);
    this.pins = new LatchedPins(
      runner,
      [stby, ...channels.flatMap((c) => [c.in1, c.in2, c.pwm])],
      () => this.meters.advance(),
      () => this.listeners.forEach((fn) => fn()),
    );
    this.sampler = [this.meter(0), this.meter(1)];
  }

  /** Whether STBY holds the chip in standby (or it has no supply). */
  get standby(): boolean {
    return !this.powered || !this.pins.level(this.stby);
  }

  /** Outputs AO1, AO2, BO1, BO2 right now. */
  outputs(): DriverOutput[] {
    const standby = this.standby;
    return this.channels.flatMap((c) =>
      tb6612Outputs(
        this.pins.level(c.in1),
        this.pins.level(c.in2),
        this.pins.level(c.pwm),
        standby,
      ),
    );
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  /** Drive of motor `m` (0 = A, 1 = B): +1 "CW" (O1 high), −1 "CCW", 0 braked or stopped. */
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
