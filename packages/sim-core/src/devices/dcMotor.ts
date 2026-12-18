import type { ModelRunner } from "./runner";

/** Volts on a motor terminal right now, or undefined while it floats (an off driver output). */
export type Terminal = () => number | undefined;

/**
 * A brushed DC motor with no load. Its speed is proportional to the voltage across its
 * terminals: `rpm` at `ratedVolts`, turning the other way when the voltage reverses. With
 * either terminal floating it coasts, and with both at the same level it is braked; both leave
 * it still (inertia is not modelled). The shaft turns by the integral of the voltage over time,
 * so PWM gives the duty cycle's fraction of the speed. Call `update()` after any terminal may
 * have changed; the time since the previous call is counted at the old voltage.
 */
export class DcMotor {
  /** Shaft angle in degrees, 0–360. Positive voltage (M+ above M−) turns it clockwise. */
  angle = 0;
  /** Average speed in rpm over the last window `sample()` read. */
  speed = 0;
  private volts = 0;
  private integral = 0;
  private last: number;
  private since: number;

  constructor(
    private readonly runner: ModelRunner,
    private readonly plus: Terminal,
    private readonly minus: Terminal,
    readonly rpm = 200,
    readonly ratedVolts = 5,
  ) {
    this.last = this.since = runner.millis;
    this.volts = this.across();
  }

  private across(): number {
    const a = this.plus();
    const b = this.minus();
    return a === undefined || b === undefined ? 0 : a - b;
  }

  private advance(): void {
    const now = this.runner.millis;
    const dt = now - this.last;
    if (dt <= 0) return;
    this.integral += this.volts * dt;
    const turn = (this.volts / this.ratedVolts) * this.rpm * 0.006 * dt; // rpm × 360° / 60000 ms
    this.angle = (((this.angle + turn) % 360) + 360) % 360;
    this.last = now;
  }

  /** Voltage across the terminals right now. */
  get voltage(): number {
    return this.volts;
  }

  update(): void {
    this.advance();
    this.volts = this.across();
  }

  /** Average speed in rpm since the previous call; also sets `speed`. */
  sample(): number {
    this.advance();
    const window = this.last - this.since;
    const volts = window > 0 ? this.integral / window : this.volts;
    this.speed = (volts / this.ratedVolts) * this.rpm;
    this.integral = 0;
    this.since = this.last;
    return this.speed;
  }
}
