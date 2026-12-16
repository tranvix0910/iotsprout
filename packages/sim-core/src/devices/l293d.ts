import type { AvrRunner } from "../avr/AvrRunner";
import { PinLevels } from "./pinLevels";
import type { PinSource } from "./sevenSegment";

export interface L293dPins {
  en12?: PinSource;
  in1?: PinSource;
  in2?: PinSource;
  en34?: PinSource;
  in3?: PinSource;
  in4?: PinSource;
}

export type HalfBridge = "high" | "low" | "off";
export type BridgeState = "forward" | "reverse" | "brake" | "coast";

/** Typical output drops at 0.6 A (datasheet electrical characteristics): VOH = VCC2 − 1.4 V. */
const HIGH_DROP = 1.4;
const LOW_DROP = 1.2;

/**
 * A TI L293D quadruple half-H driver used as two H-bridges: outputs 1Y/2Y form bridge 1 and
 * 3Y/4Y bridge 2, with a motor across each pair. A half-H output follows its A input while its
 * enable (1,2EN or 3,4EN) is HIGH and is high impedance while it is LOW (datasheet function
 * table). Unwired inputs read LOW.
 *
 * `bridge(n).drive` is the average of (Y1 − Y2) over time, from −1 to 1, so PWM on either the
 * enable or an input pin sets the motor's average voltage. `sample()` starts a new averaging
 * window. Equal outputs with the bridge on brake the motor; enable LOW lets it coast.
 * shortcut: the motor itself (back-EMF, inertia, flyback current) is not modelled.
 */
export class L293d {
  private readonly levels: PinLevels;
  private readonly area = [0, 0];
  private readonly current = [0, 0];
  private since = 0;
  private last = 0;

  constructor(
    runner: AvrRunner,
    private readonly pins: L293dPins,
  ) {
    this.levels = new PinLevels(runner, Object.values(pins), () => this.integrate());
    this.since = this.last = this.levels.seconds;
    this.current[0] = this.differential(0);
    this.current[1] = this.differential(1);
  }

  /** The four half-H outputs 1Y–4Y. */
  outputs(): HalfBridge[] {
    const p = this.pins;
    const out = (en: PinSource | undefined, a: PinSource | undefined): HalfBridge =>
      !this.levels.get(en, false) ? "off" : this.levels.get(a, false) ? "high" : "low";
    return [out(p.en12, p.in1), out(p.en12, p.in2), out(p.en34, p.in3), out(p.en34, p.in4)];
  }

  /** Average drive since the last `sample()` and the present state of bridge 1 or 2. */
  bridge(n: 1 | 2): { drive: number; state: BridgeState } {
    this.integrate();
    const i = n - 1;
    const span = this.last - this.since;
    const drive = span > 0 ? this.area[i]! / span : this.current[i]!;
    const [a, b] = this.outputs().slice(2 * i, 2 * i + 2);
    const state: BridgeState =
      a === "off" || b === "off"
        ? "coast"
        : a === b
          ? "brake"
          : a === "high"
            ? "forward"
            : "reverse";
    return { drive: Object.is(drive, -0) ? 0 : drive, state };
  }

  /** Start a new averaging window for `bridge().drive`. */
  sample(): void {
    this.integrate();
    this.area[0] = this.area[1] = 0;
    this.since = this.last;
  }

  /** Voltage across a motor at `drive` with motor supply VCC2 (4.5–36 V). */
  motorVolts(drive: number, vcc2: number): number {
    return drive * Math.max(0, vcc2 - HIGH_DROP - LOW_DROP);
  }

  private differential(i: number): number {
    const [a, b] = this.outputs().slice(2 * i, 2 * i + 2);
    if (a === "off" || b === "off") return 0;
    return (a === "high" ? 1 : 0) - (b === "high" ? 1 : 0);
  }

  private integrate(): void {
    const now = this.levels.seconds;
    for (const i of [0, 1]) this.area[i]! += this.current[i]! * (now - this.last);
    this.last = now;
    this.current[0] = this.differential(0);
    this.current[1] = this.differential(1);
  }
}
