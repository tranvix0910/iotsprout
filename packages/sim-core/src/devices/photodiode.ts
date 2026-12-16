import type { AvrRunner } from "../avr/AvrRunner";
import { adcChannelOf, type ArduinoPin } from "../avr/pins";

/** Reverse light current per lux: 50 µA at 1000 lx, standard illuminant A (BPW34 datasheet). */
const AMPS_PER_LUX = 50e-6 / 1000;
/** Typical dark current (BPW34 datasheet). */
const DARK_AMPS = 2e-9;
const SUPPLY = 5;

/**
 * A silicon PIN photodiode such as the Vishay BPW34, reverse biased from 5 V with a load
 * resistor to GND (photoconductive mode). Its photocurrent is linear in illuminance (50 µA at
 * 1 klx) plus a 2 nA dark current. The output pin, between the diode and the resistor, carries
 * I·R, which cannot rise above the supply.
 * shortcut: the spectral response is folded into the single lux figure for illuminant A.
 */
export class Photodiode {
  private illuminance = 0;

  constructor(
    private readonly runner: AvrRunner,
    private readonly out: ArduinoPin | undefined,
    /** Load resistor in ohms. */
    readonly loadOhms = 10_000,
  ) {
    this.apply();
  }

  /** Illuminance on the diode in lux. */
  get lux(): number {
    return this.illuminance;
  }
  set lux(v: number) {
    this.illuminance = Math.max(0, Number.isFinite(v) ? v : 0);
    this.apply();
  }

  /** Reverse current in µA. */
  get microamps(): number {
    return (DARK_AMPS + AMPS_PER_LUX * this.illuminance) * 1e6;
  }

  /** Voltage across the load resistor. */
  get volts(): number {
    return Math.min(SUPPLY, (this.microamps / 1e6) * this.loadOhms);
  }

  private apply(): void {
    if (!this.out) return;
    // Wired to a digital-only pin the sketch can only digitalRead it (2.5 V switch point).
    if (adcChannelOf(this.out) === undefined) this.runner.setPin(this.out, this.volts >= 2.5);
    else this.runner.setAnalog(this.out, this.volts);
  }
}
