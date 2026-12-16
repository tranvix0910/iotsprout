import { checkValue } from "./errors";
import { Element, volt, type Mna, type Paths, type StampContext } from "./element";

/** How firmware has configured a pin. */
export type PinDrive =
  { mode: "output"; level: 0 | 1 } | { mode: "input" } | { mode: "input-pullup" };

/** Electrical figures of one microcontroller's GPIO pins. */
export interface McuPinSpec {
  /** Supply voltage the pin drives to, V. */
  vdd: number;
  /** Output driver resistance (same for high and low), Ω. */
  rOut: number;
  /** Internal pull-up resistance, Ω. */
  rPullUp: number;
  /** Input resistance of a high-impedance pin, Ω. Only used to tell "held" from "floating". */
  rInput: number;
  /** Highest voltage read as LOW, and lowest read as HIGH, V. */
  vil: number;
  vih: number;
  adcBits: number;
  /** ADC reference voltage, V. */
  vref: number;
}

/**
 * ATmega328P at 5 V (Arduino Uno and Nano), from its datasheet, section "DC Characteristics":
 * VOH ≥ 4.2 V at −20 mA and VOL ≤ 0.9 V at 20 mA (typical curves show about 0.5 V of drop,
 * so 25 Ω); pull-up 20–50 kΩ; VIL max 0.3·VCC, VIH min 0.6·VCC; 10-bit ADC with
 * ADC = Vin·1024/VREF; input leakage at most 1 µA.
 */
export const ATMEGA328P: McuPinSpec = {
  vdd: 5,
  rOut: 25,
  rPullUp: 35e3,
  rInput: 1e9,
  vil: 1.5,
  vih: 3,
  adcBits: 10,
  vref: 5,
};

const TO_GROUND: Paths = [[0, 1]];

/**
 * One microcontroller pin, between its net and ground. An output is a Thevenin source of
 * `vdd` or 0 V behind `rOut`; INPUT_PULLUP is `vdd` behind `rPullUp`; INPUT is `rInput` to
 * ground and counts as a weak path, so a pin with nothing else attached is reported in
 * `Solution.floating` instead of failing the solve. `current`: out of the pin into the circuit.
 */
export class McuPin extends Element {
  constructor(
    id: string,
    node: string,
    private drive: PinDrive,
    readonly spec: McuPinSpec = ATMEGA328P,
  ) {
    super(id, [node, "0"]);
    checkValue(id, "VDD", spec.vdd, true);
    checkValue(id, "output resistance", spec.rOut, true);
    checkValue(id, "pull-up resistance", spec.rPullUp, true);
    checkValue(id, "input resistance", spec.rInput, true);
  }

  /** Changes the pin mode or level; takes effect at the next solve or step. */
  setDrive(drive: PinDrive): void {
    this.drive = drive;
  }

  getDrive(): PinDrive {
    return this.drive;
  }

  paths(): Paths {
    return TO_GROUND;
  }

  override isWeak(): boolean {
    return this.drive.mode === "input";
  }

  /** Thevenin source volts and resistance for the present drive. */
  private source(): [number, number] {
    const d = this.drive;
    if (d.mode === "output") return [d.level ? this.spec.vdd : 0, this.spec.rOut];
    if (d.mode === "input-pullup") return [this.spec.vdd, this.spec.rPullUp];
    return [0, this.spec.rInput];
  }

  stamp(m: Mna, ctx: StampContext): void {
    const [v, r] = this.source();
    const n = this.nodes[0]!;
    m.conductance(n, -1, 1 / r);
    m.rhs(n, (v * ctx.scale) / r);
  }

  current(ctx: StampContext): number {
    const [v, r] = this.source();
    return (v - volt(ctx.x, this.nodes[0]!)) / r;
  }
}

/** Digital level of a pin at `volts`; between the thresholds it keeps `previous` (default LOW). */
export function readDigital(volts: number, spec: McuPinSpec, previous: 0 | 1 = 0): 0 | 1 {
  if (volts <= spec.vil) return 0;
  if (volts >= spec.vih) return 1;
  return previous;
}

/** ADC code for `volts`: floor(Vin·2^bits/VREF), clamped to the converter's range. */
export function readAdc(volts: number, spec: McuPinSpec): number {
  const full = 2 ** spec.adcBits;
  const code = Math.floor((volts * full) / spec.vref);
  return Math.min(full - 1, Math.max(0, Number.isFinite(code) ? code : 0));
}
