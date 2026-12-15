import type { AvrRunner } from "../avr/AvrRunner";
import { adcChannelOf, type ArduinoPin } from "../avr/pins";

/**
 * A sensor breakout with an analog output and an LM393 comparator output (MQ gas, flame, sound
 * and similar modules). AOUT carries `volts`; DOUT is the comparator against the module's
 * trimmer `threshold`. With `activeLow` (the usual wiring) DOUT goes LOW while AOUT is above
 * the threshold.
 */
export class AnalogSensorModule {
  private value = 0;
  private limit = 2.5;

  constructor(
    private readonly runner: AvrRunner,
    private readonly aout: ArduinoPin | undefined,
    private readonly dout: ArduinoPin | undefined,
    readonly activeLow = true,
  ) {
    this.apply();
  }

  /** AOUT voltage, 0–5 V. */
  get volts(): number {
    return this.value;
  }
  set volts(v: number) {
    this.value = Math.min(5, Math.max(0, v));
    this.apply();
  }

  /** Comparator threshold in volts. */
  get threshold(): number {
    return this.limit;
  }
  set threshold(v: number) {
    this.limit = v;
    this.apply();
  }

  /** Whether DOUT signals "detected" (LOW when activeLow). */
  get triggered(): boolean {
    return this.value > this.limit;
  }

  private apply(): void {
    // AOUT wired to a digital-only pin: the sketch can only digitalRead it.
    // shortcut: 2.5 V switch point instead of the AVR's 1.5–3 V input band, fine for learners.
    if (this.aout && adcChannelOf(this.aout) === undefined)
      this.runner.setPin(this.aout, this.value >= 2.5);
    else if (this.aout) this.runner.setAnalog(this.aout, this.value);
    if (this.dout) this.runner.setPin(this.dout, this.triggered !== this.activeLow);
  }
}

// MQ-2 (Hanwei datasheet): Rs falls with gas concentration on a straight line in log-log
// (Fig. 1). The module reads Rs through a load resistor RL: AOUT = Vc · RL / (Rs + RL).
// Slope −0.47 is the usual fit to the LPG line of Fig. 1; RL = 4·R0 is our choice so the
// default 4.4 V threshold trips at a few thousand ppm, inside the 300–10000 ppm range.
const MQ2_SLOPE = -0.47;
const MQ2_RL_OVER_R0 = 4;

/** AOUT of an MQ-2 module at a gas concentration in ppm (relative scale, see comment). */
export function mq2Volts(ppm: number): number {
  const rsOverR0 = (Math.max(1, ppm) / 1000) ** MQ2_SLOPE;
  return (5 * MQ2_RL_OVER_R0) / (rsOverR0 + MQ2_RL_OVER_R0);
}

/** An MQ-2 gas sensor module; set `ppm` and AOUT/DOUT follow. */
export class GasSensor extends AnalogSensorModule {
  private gas = 400;

  constructor(runner: AvrRunner, aout: ArduinoPin | undefined, dout: ArduinoPin | undefined) {
    super(runner, aout, dout);
    this.threshold = 4.4;
    this.ppm = 400;
  }

  get ppm(): number {
    return this.gas;
  }
  set ppm(v: number) {
    this.gas = v;
    this.volts = mq2Volts(v);
  }
}
