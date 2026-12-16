import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

const cycles = (seconds: number) => Math.round(seconds * CLOCK_HZ);

/**
 * An HC-SR501 style PIR motion sensor. Motion drives OUT HIGH for `delayTime` seconds; with
 * `retrigger` on (the H jumper), motion while OUT is HIGH restarts that time. After OUT falls
 * the sensor ignores motion for `inhibitTime` seconds (about 2.5 s on the HC-SR501 module;
 * 1.2 s is the part's default).
 */
export class PirSensor {
  delayTime = 5;
  inhibitTime = 1.2;
  retrigger = true;
  private high = false;
  private inhibited = false;
  private readonly fall = () => this.end();
  private readonly ready = () => (this.inhibited = false);

  constructor(
    private readonly runner: ModelRunner,
    private readonly out: ArduinoPin | undefined,
  ) {
    this.drive(false);
  }

  /** OUT level. */
  get output(): boolean {
    return this.high;
  }

  /** Report motion in front of the sensor. Returns false if it was ignored. */
  motion(): boolean {
    const { cpu } = this.runner;
    if (this.inhibited) return false;
    if (this.high) {
      if (!this.retrigger) return false;
      cpu.updateClockEvent(this.fall, cycles(this.delayTime));
      return true;
    }
    this.drive(true);
    cpu.addClockEvent(this.fall, cycles(this.delayTime));
    return true;
  }

  private end(): void {
    this.drive(false);
    this.inhibited = true;
    this.runner.cpu.addClockEvent(this.ready, cycles(this.inhibitTime));
  }

  private drive(high: boolean): void {
    this.high = high;
    if (this.out) this.runner.setPin(this.out, high);
  }
}
