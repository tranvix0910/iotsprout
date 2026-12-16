import type { AvrRunner } from "../avr/AvrRunner";
import type { ArduinoPin } from "../avr/pins";

/** Reverse light current per lux: 50 µA at 1 klx (BPW34 datasheet, VR = 5 V, illuminant A). */
export const PHOTODIODE_AMPS_PER_LUX = 50e-9;
/** Reverse dark current at VR = 10 V (BPW34 datasheet, typical). */
export const PHOTODIODE_DARK_AMPS = 2e-9;
/** The module's load resistor: AO = photocurrent × 47 kΩ, about 2.35 V at 1000 lux. */
export const PHOTODIODE_LOAD_OHMS = 47_000;
/** AO cannot rise past the LM393 module's supply minus its output swing. */
const AO_MAX = 4.5;

/** AO of the module at an illuminance in lux. */
export const photodiodeVolts = (lux: number) =>
  Math.min(
    AO_MAX,
    (Math.max(0, lux) * PHOTODIODE_AMPS_PER_LUX + PHOTODIODE_DARK_AMPS) * PHOTODIODE_LOAD_OHMS,
  );

/**
 * A photodiode light sensor module: a BPW34-class PIN photodiode in reverse bias whose
 * photocurrent, linear in illuminance, flows through a load resistor to give AO, and an LM393
 * comparator that pulls DO LOW (lighting the DO LED) while AO is above the trimmer's
 * `threshold` volts. Unlike a photoresistor, AO is proportional to light.
 */
export class PhotodiodeModule {
  private lx = 0;
  private limit: number;

  constructor(
    private readonly runner: AvrRunner,
    private readonly pins: { ao?: ArduinoPin; do?: ArduinoPin },
    threshold = 1,
  ) {
    this.limit = threshold;
    this.apply();
  }

  /** Illuminance on the photodiode, in lux. */
  get lux(): number {
    return this.lx;
  }
  set lux(v: number) {
    this.lx = Math.max(0, v);
    this.apply();
  }

  /** AO in volts. */
  get ao(): number {
    return photodiodeVolts(this.lx);
  }

  get threshold(): number {
    return this.limit;
  }
  set threshold(v: number) {
    this.limit = v;
    this.apply();
  }

  /** Whether the comparator has tripped: light above the threshold, DO LOW. */
  get triggered(): boolean {
    return this.ao > this.limit;
  }

  private apply(): void {
    if (this.pins.ao) this.runner.setAnalog(this.pins.ao, this.ao);
    if (this.pins.do) this.runner.setPin(this.pins.do, !this.triggered);
  }
}
