import { checkValue, invalid } from "../errors";
import {
  Element,
  volt,
  type AnalogWarning,
  type Mna,
  type Paths,
  type StampContext,
} from "../element";

const BOTH: Paths = [[0, 1]];
const NONE: Paths = [];

/** Electrolytics tolerate about 1 V of reverse bias; more damages the oxide layer. */
const REVERSE_LIMIT = 1;

/** `current`: from terminal a to terminal b through the resistor. */
export class Resistor extends Element {
  constructor(
    id: string,
    a: string,
    b: string,
    readonly ohms: number,
  ) {
    super(id, [a, b]);
    checkValue(id, "resistance", ohms, true);
  }
  paths(): Paths {
    return BOTH;
  }
  stamp(m: Mna): void {
    m.conductance(this.nodes[0]!, this.nodes[1]!, 1 / this.ohms);
  }
  current(ctx: StampContext): number {
    return (volt(ctx.x, this.nodes[0]!) - volt(ctx.x, this.nodes[1]!)) / this.ohms;
  }
}

/** Backward-Euler companion model; open in DC. `current`: from a to b (charging). */
export class Capacitor extends Element {
  constructor(
    id: string,
    a: string,
    b: string,
    readonly farads: number,
    /** Electrolytic: terminal a is +, and reverse bias is reported as a warning. */
    readonly polarized = false,
  ) {
    super(id, [a, b]);
    checkValue(id, "capacitance", farads, true);
  }
  paths(dc: boolean): Paths {
    return dc ? NONE : BOTH;
  }
  stamp(m: Mna, ctx: StampContext): void {
    if (ctx.dt === 0) return;
    const [a, b] = this.nodes as [number, number];
    const g = this.farads / ctx.dt;
    m.conductance(a, b, g);
    m.currentSource(b, a, g * (volt(ctx.prev, a) - volt(ctx.prev, b)));
  }
  current(ctx: StampContext): number {
    if (ctx.dt === 0) return 0;
    const [a, b] = this.nodes as [number, number];
    const now = volt(ctx.x, a) - volt(ctx.x, b);
    const before = volt(ctx.prev, a) - volt(ctx.prev, b);
    return (this.farads / ctx.dt) * (now - before);
  }
  warnings(ctx: StampContext): AnalogWarning[] {
    if (!this.polarized) return [];
    const v = volt(ctx.x, this.nodes[0]!) - volt(ctx.x, this.nodes[1]!);
    if (v >= -REVERSE_LIMIT) return [];
    return [
      {
        code: "reverse-polarity",
        element: this.id,
        message: `${this.id} is reverse biased by ${(-v).toFixed(2)} V: turn the electrolytic capacitor around`,
      },
    ];
  }
}

/** Branch current is the unknown; a short in DC. `current`: from a to b. */
export class Inductor extends Element {
  override readonly branchCount = 1;
  constructor(
    id: string,
    a: string,
    b: string,
    readonly henries: number,
  ) {
    super(id, [a, b]);
    checkValue(id, "inductance", henries, true);
  }
  paths(): Paths {
    return BOTH;
  }
  stamp(m: Mna, ctx: StampContext): void {
    const [a, b] = this.nodes as [number, number];
    const j = this.branches[0]!;
    m.voltageSource(j, a, b, 0);
    if (ctx.dt > 0) {
      const r = this.henries / ctx.dt;
      m.add(j, j, -r);
      m.rhs(j, -r * ctx.prev[j]!);
    }
  }
  current(ctx: StampContext): number {
    return ctx.x[this.branches[0]!]!;
  }
}

export type Signal = number | ((time: number) => number);

/**
 * Voltage source with an optional series resistance (a battery's internal resistance, a
 * generator's 50 Ω output). `current`: delivered out of the + terminal into the circuit.
 */
export class VoltageSource extends Element {
  override readonly branchCount = 1;
  constructor(
    id: string,
    pos: string,
    neg: string,
    public value: Signal,
    readonly seriesOhms = 0,
  ) {
    super(id, [pos, neg]);
    if (typeof value === "number") checkValue(id, "voltage", value);
    checkValue(id, "series resistance", seriesOhms);
    if (seriesOhms < 0) throw invalid(`${id}: series resistance must not be negative`);
  }
  paths(): Paths {
    return BOTH;
  }
  volts(time: number): number {
    const v = typeof this.value === "number" ? this.value : this.value(time);
    return checkValue(this.id, `voltage at t = ${time} s`, v);
  }
  stamp(m: Mna, ctx: StampContext): void {
    const [p, n] = this.nodes as [number, number];
    m.voltageSource(this.branches[0]!, p, n, this.volts(ctx.time) * ctx.scale, this.seriesOhms);
  }
  current(ctx: StampContext): number {
    return -ctx.x[this.branches[0]!]!;
  }
}

/** Ideal current source pushing `amps` from terminal a, through itself, out of b. */
export class CurrentSource extends Element {
  constructor(
    id: string,
    a: string,
    b: string,
    public amps: number,
  ) {
    super(id, [a, b]);
    checkValue(id, "current", amps);
  }
  paths(): Paths {
    return NONE;
  }
  stamp(m: Mna, ctx: StampContext): void {
    m.currentSource(this.nodes[0]!, this.nodes[1]!, this.amps * ctx.scale);
  }
  current(): number {
    return this.amps;
  }
}

export interface WaveformOptions {
  shape: "sine" | "square" | "triangle";
  /** Hz. */
  frequency: number;
  /** Peak volts. */
  amplitude: number;
  /** DC offset in volts (default 0). */
  offset?: number;
}

/** A periodic signal starting at phase 0: sine and triangle rise from the offset, square starts high. */
export function waveform({
  shape,
  frequency,
  amplitude,
  offset = 0,
}: WaveformOptions): (t: number) => number {
  checkValue("waveform", "frequency", frequency, true);
  checkValue("waveform", "amplitude", amplitude);
  checkValue("waveform", "offset", offset);
  return (t) => {
    const cycles = t * frequency;
    const phase = cycles - Math.floor(cycles);
    if (shape === "sine") return offset + amplitude * Math.sin(2 * Math.PI * cycles);
    if (shape === "square") return offset + (phase < 0.5 ? amplitude : -amplitude);
    const unit = phase < 0.25 ? 4 * phase : phase < 0.75 ? 2 - 4 * phase : 4 * phase - 4;
    return offset + amplitude * unit;
  };
}
