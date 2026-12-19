import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

// Capacitive soil moisture sensor v1.2 (TLC555 oscillator, RC peak detector, 3.3 V regulator
// on board). Its AOUT falls as the soil gets wetter: about 3.0 V in dry air and 1.2 V in water
// on a 5 V supply, the calibration figures sellers and makers commonly measure for v1.2.
export const SOIL_DRY_VOLTS = 3.0;
export const SOIL_WET_VOLTS = 1.2;

/** AOUT of the soil sensor at a moisture of 0 (dry air) to 100 % (in water). */
export const soilVolts = (moisture: number) =>
  SOIL_DRY_VOLTS - ((SOIL_DRY_VOLTS - SOIL_WET_VOLTS) * Math.min(100, Math.max(0, moisture))) / 100;

/** A capacitive soil moisture sensor: AOUT drops linearly from dry to wet. */
export class SoilMoistureSensor {
  private value = 0;

  constructor(
    private readonly runner: ModelRunner,
    private readonly aout: ArduinoPin | undefined,
  ) {
    this.apply();
  }

  /** Moisture, 0 (dry) to 100 % (water). */
  get moisture(): number {
    return this.value;
  }
  set moisture(v: number) {
    this.value = Math.min(100, Math.max(0, v));
    this.apply();
  }

  get volts(): number {
    return soilVolts(this.value);
  }

  private apply(): void {
    if (this.aout) this.runner.setAnalog(this.aout, this.volts);
  }
}

/** TTP223 fast-mode response time (datasheet: about 60 ms), in CPU cycles. */
const TTP223_MIN_TOUCH = (60 * CLOCK_HZ) / 1000;

/**
 * A TTP223 capacitive touch module. With the A and B jumpers open (as shipped) SIG is HIGH while
 * touched and LOW otherwise (direct mode, active high); closing A makes it active low and closing
 * B makes it a toggle that flips on each touch (TTP223 datasheet, TOG and AHLB pins).
 */
export class Ttp223 {
  private touching = false;
  private latched = false;
  /** A release waiting for the minimum touch time to pass. */
  private releasing = false;
  private touchedAt = 0;

  constructor(
    private readonly runner: ModelRunner,
    private readonly sig: ArduinoPin | undefined,
    readonly activeLow = false,
    readonly toggle = false,
  ) {
    this.apply();
  }

  get touched(): boolean {
    return this.touching;
  }
  /**
   * Touch or release the pad. A touch shorter than the chip's fast-mode response (about 60 ms)
   * still shows on SIG for that long, so a quick tap on the canvas is seen by a polling sketch.
   */
  set touched(on: boolean) {
    const cpu = this.runner.cpu;
    if (on) {
      if (this.releasing) cpu.clearClockEvent(this.release);
      this.releasing = false;
      if (this.touching) return;
      if (this.toggle) this.latched = !this.latched;
      this.touching = true;
      this.touchedAt = cpu.cycles;
      this.apply();
      return;
    }
    if (!this.touching || this.releasing) return;
    const left = this.touchedAt + TTP223_MIN_TOUCH - cpu.cycles;
    if (left <= 0) {
      this.release();
      return;
    }
    this.releasing = true;
    cpu.addClockEvent(this.release, left);
  }

  private readonly release = () => {
    this.releasing = false;
    this.touching = false;
    this.apply();
  };

  /** Whether the output is in its active state (the module's red LED is lit). */
  get active(): boolean {
    return this.toggle ? this.latched : this.touching;
  }

  private apply(): void {
    if (this.sig) this.runner.setPin(this.sig, this.active !== this.activeLow);
  }
}

/**
 * An IR line-tracking module with TCRT5000 reflective sensors and an LM393 per channel. White
 * ground reflects the IR, so the output is LOW and the channel LED lights; a black line
 * absorbs it and the output goes HIGH (the usual module wiring).
 */
export class LineSensor {
  private readonly lines: boolean[];

  constructor(
    private readonly runner: ModelRunner,
    private readonly outs: (ArduinoPin | undefined)[],
  ) {
    this.lines = outs.map(() => false);
    this.apply();
  }

  /** Number of channels (eyes). */
  get channels(): number {
    return this.lines.length;
  }

  /** Whether a black line is under channel `i`. */
  onLine(i: number): boolean {
    return this.lines[i] ?? false;
  }
  setLine(i: number, on: boolean): void {
    if (i < 0 || i >= this.lines.length) return;
    this.lines[i] = on;
    this.apply();
  }

  private apply(): void {
    this.outs.forEach((pin, i) => pin && this.runner.setPin(pin, this.lines[i]!));
  }
}
