import type { AvrRunner } from "../avr/AvrRunner";
import type { ArduinoPin } from "../avr/pins";

/**
 * An IR flame sensor module (YG1006 phototransistor + LM393 comparator). More IR lowers the
 * phototransistor's voltage, so AOUT falls from 5 V (no flame) toward 0 V (flame close by).
 * The comparator pulls DOUT LOW, lighting the module's LED, while AOUT is below the trimmer's
 * `threshold` volts. `flame` sets the IR level from 0 (none) to 1 (saturated).
 */
export class FlameSensor {
  private volts = 5;
  private limit: number;

  constructor(
    private readonly runner: AvrRunner,
    private readonly pins: { aout?: ArduinoPin; dout?: ArduinoPin },
    threshold = 2.5,
  ) {
    this.limit = threshold;
    this.apply();
  }

  /** IR level, 0 (no flame) to 1. */
  get flame(): number {
    return 1 - this.volts / 5;
  }
  set flame(v: number) {
    this.volts = 5 * (1 - Math.min(1, Math.max(0, v)));
    this.apply();
  }

  /** AOUT in volts. */
  get aout(): number {
    return this.volts;
  }

  /** Comparator reference set by the trimmer, in volts. */
  get threshold(): number {
    return this.limit;
  }
  set threshold(v: number) {
    this.limit = v;
    this.apply();
  }

  /** Whether the comparator has tripped (DOUT LOW). */
  get triggered(): boolean {
    return this.volts < this.limit;
  }

  private apply(): void {
    if (this.pins.aout) this.runner.setAnalog(this.pins.aout, this.volts);
    if (this.pins.dout) this.runner.setPin(this.pins.dout, !this.triggered);
  }
}
