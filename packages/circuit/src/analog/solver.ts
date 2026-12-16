import { AnalogError, checkValue, invalid } from "./errors";
import {
  GROUND,
  Mna,
  luSolve,
  notConverged,
  type AnalogWarning,
  type Element,
  type StampContext,
} from "./element";

/** Net names that mean ground. */
export const GROUND_NAMES: ReadonlySet<string> = new Set(["0", "gnd", "GND"]);

/** Conductance from every node to ground, so off junctions never leave a row empty. */
const GMIN = 1e-12;
const DEFAULT_MAX_ITERATIONS = 100;
/** Source-stepping ramp for a DC point that does not converge directly. */
const SOURCE_STEPS = 20;
/** A transient step that does not converge is halved at most this many times. */
const MAX_HALVINGS = 8;

export class Circuit {
  readonly elements: Element[] = [];
  private readonly ids = new Set<string>();

  add<T extends Element>(element: T): T {
    if (this.ids.has(element.id)) throw invalid(`Duplicate element id "${element.id}"`);
    this.ids.add(element.id);
    this.elements.push(element);
    return element;
  }
}

export interface SolveOptions {
  /** Newton iterations allowed per solve (default 100). */
  maxIterations?: number;
}

/**
 * Node voltages and device currents at one time point. Currents are worked out when the
 * solution is made: elements are mutable (a pin's drive, their node numbers when solved in
 * another circuit), and a solution must keep reading the moment it describes.
 */
export class Solution {
  private readonly currents = new Map<string, number>();

  constructor(
    private readonly system: System,
    private readonly ctx: StampContext,
    readonly time: number,
    readonly warnings: AnalogWarning[],
    /** Nodes held only by high-impedance inputs: their voltage is meaningless. */
    readonly floating: string[],
  ) {
    for (const [id, e] of system.byId) this.currents.set(id, e.current(ctx));
  }

  /** Voltage of a net, in volts, relative to ground. */
  v(node: string): number {
    if (GROUND_NAMES.has(node)) return 0;
    const index = this.system.nodeIndex.get(node);
    if (index === undefined) throw invalid(`Unknown node "${node}"`);
    return this.ctx.x[index]!;
  }

  /** Current of an element, in amperes (each device documents its direction). */
  i(id: string): number {
    const amps = this.currents.get(id);
    if (amps === undefined) throw invalid(`Unknown element "${id}"`);
    return amps;
  }
}

class System {
  readonly nodeIndex = new Map<string, number>();
  readonly nodeNames: string[] = [];
  readonly byId = new Map<string, Element>();
  readonly elements: Element[];
  readonly nodeCount: number;
  readonly size: number;
  readonly mna: Mna;
  readonly x: Float64Array;
  readonly prev: Float64Array;
  /** Solution before `prev`, kept so capacitor currents can be reported. */
  readonly before: Float64Array;
  private readonly next: Float64Array;
  private readonly maxIterations: number;
  private weakFloating: string[] = [];

  constructor(circuit: Circuit, options: SolveOptions) {
    this.elements = [...circuit.elements];
    if (this.elements.length === 0) throw invalid("The circuit is empty");
    this.maxIterations = Math.max(1, Math.floor(options.maxIterations ?? DEFAULT_MAX_ITERATIONS));
    for (const e of this.elements) {
      this.byId.set(e.id, e);
      e.nodes = e.terminals.map((t) => (GROUND_NAMES.has(t) ? GROUND : this.node(t)));
      for (let k = 0; k < e.internalNodes; k++) e.nodes.push(this.node(`${e.id}#${k}`));
    }
    this.nodeCount = this.nodeNames.length;
    let next = this.nodeCount;
    for (const e of this.elements) {
      e.branches = [];
      for (let k = 0; k < e.branchCount; k++) e.branches.push(next++);
    }
    this.size = next;
    this.mna = new Mna(this.size);
    this.x = new Float64Array(this.size);
    this.prev = new Float64Array(this.size);
    this.before = new Float64Array(this.size);
    this.next = new Float64Array(this.size);
  }

  private node(name: string): number {
    let index = this.nodeIndex.get(name);
    if (index === undefined) {
      index = this.nodeNames.length;
      this.nodeIndex.set(name, index);
      this.nodeNames.push(name);
    }
    return index;
  }

  private unknownName(k: number): string {
    if (k < this.nodeCount) return `node "${this.nodeNames[k]}"`;
    const owner = this.elements.find((e) => e.branches.includes(k));
    return `the current through ${owner?.id ?? "?"}`;
  }

  /** Throws for nodes with no DC path to ground; remembers nodes held only weakly. */
  checkFloating(dc: boolean): void {
    const ground = this.nodeCount;
    const parent = Array.from({ length: ground + 1 }, (_, i) => i);
    const find = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
      return i;
    };
    const join = (weak: boolean) => {
      for (const e of this.elements) {
        if (e.isWeak() !== weak) continue;
        for (const [a, b] of e.paths(dc)) {
          const na = e.nodes[a]!;
          const nb = e.nodes[b]!;
          parent[find(na < 0 ? ground : na)] = find(nb < 0 ? ground : nb);
        }
      }
    };
    const loose = () => this.nodeNames.filter((_, i) => find(i) !== find(ground));
    join(false);
    const strongLoose = loose();
    join(true);
    const none = loose();
    if (none.length) {
      const nodes = [...none].sort();
      throw new AnalogError(
        "floating",
        `No DC path to ground from ${nodes.map((n) => `"${n}"`).join(", ")}` +
          (dc ? " (capacitors are open in DC)" : ""),
        nodes,
      );
    }
    this.weakFloating = strongLoose.sort();
  }

  /** Newton iteration from `guess`; the result is in `x`. False when it does not settle. */
  newton(time: number, dt: number, scale: number, guess: Float64Array): boolean {
    const { mna, x, next, size, nodeCount } = this;
    x.set(guess);
    let limited: boolean;
    const ctx: StampContext = {
      x,
      prev: this.prev,
      dt,
      time,
      scale,
      limited: () => (limited = true),
    };
    for (let iteration = 0; iteration < this.maxIterations; iteration++) {
      limited = false;
      mna.clear();
      for (const e of this.elements) e.stamp(mna, ctx);
      for (let i = 0; i < nodeCount; i++) mna.add(i, i, GMIN);
      const bad = luSolve(size, mna.A, mna.z, next);
      if (bad >= 0) {
        throw new AnalogError(
          "singular",
          `The circuit has no unique solution at ${this.unknownName(bad)}: look for a loop of ` +
            `voltage sources, a voltage source shorted by a wire, or inductors in parallel`,
        );
      }
      let settled = !limited;
      for (let i = 0; i < size; i++) {
        const a = next[i]!;
        if (!Number.isFinite(a)) return false;
        const tol = (i < nodeCount ? 1e-6 : 1e-9) + 1e-6 * Math.max(Math.abs(a), Math.abs(x[i]!));
        if (Math.abs(a - x[i]!) > tol) settled = false;
      }
      x.set(next);
      if (settled) return true;
    }
    return false;
  }

  dc(): void {
    for (const e of this.elements) e.reset();
    this.prev.fill(0);
    this.before.fill(0);
    this.checkFloating(true);
    const zero = new Float64Array(this.size);
    if (this.newton(0, 0, 1, zero)) return;
    // Ramp the sources up from zero, starting each step from the last solution.
    for (const e of this.elements) e.reset();
    const guess = new Float64Array(this.size);
    for (let s = 1; s <= SOURCE_STEPS; s++) {
      if (!this.newton(0, 0, s / SOURCE_STEPS, guess)) {
        throw notConverged(
          `The DC operating point did not converge within ${this.maxIterations} iterations, ` +
            `even with source stepping (stuck at ${Math.round((100 * s) / SOURCE_STEPS)} %)`,
        );
      }
      guess.set(this.x);
    }
  }

  /** Advances `prev` from `time` by `dt`, halving the step when Newton does not settle. */
  advance(time: number, dt: number, depth = 0): void {
    if (this.newton(time + dt, dt, 1, this.prev)) {
      this.before.set(this.prev);
      this.prev.set(this.x);
      this.lastDt = dt;
      return;
    }
    if (depth >= MAX_HALVINGS) {
      throw notConverged(
        `The transient step at t = ${time.toExponential(3)} s did not converge, ` +
          `even at ${dt.toExponential(3)} s`,
      );
    }
    this.advance(time, dt / 2, depth + 1);
    this.advance(time + dt / 2, dt / 2, depth + 1);
  }

  lastDt = 0;

  solution(time: number, x: Float64Array, prev: Float64Array, dt: number): Solution {
    const ctx: StampContext = {
      x: x.slice(),
      prev: prev.slice(),
      dt,
      time,
      scale: 1,
      limited: () => {},
    };
    const warnings = this.elements.flatMap((e) => e.warnings(ctx));
    return new Solution(this, ctx, time, warnings, [...this.weakFloating]);
  }
}

/** Solves the DC operating point: capacitors open, inductors shorted. */
export function solveDc(circuit: Circuit, options: SolveOptions = {}): Solution {
  const system = new System(circuit, options);
  system.dc();
  return system.solution(0, system.x, system.prev, 0);
}

export interface TransientOptions extends SolveOptions {
  /** Start from the DC operating point (default) or from all voltages and currents at zero. */
  initial?: "dc" | "zero";
}

/**
 * Steps a circuit through time with backward-Euler integration. Device values may change
 * between steps (a pin toggling, a knob turning); the circuit's wiring may not.
 */
export class Transient {
  private readonly system: System;
  private started = false;
  /** Simulated time in seconds. */
  time = 0;

  constructor(
    circuit: Circuit,
    private readonly options: TransientOptions = {},
  ) {
    this.system = new System(circuit, options);
  }

  /** Number of unknowns: nodes plus source and inductor currents. */
  get size(): number {
    return this.system.size;
  }

  step(dt: number): Solution {
    checkValue("Transient", "the time step", dt, true);
    const s = this.system;
    if (!this.started) {
      if ((this.options.initial ?? "dc") === "dc") {
        s.dc();
        s.prev.set(s.x);
      } else {
        for (const e of s.elements) e.reset();
        s.prev.fill(0);
      }
      this.started = true;
    }
    s.checkFloating(false);
    s.advance(this.time, dt);
    this.time += dt;
    return s.solution(this.time, s.prev, s.before, s.lastDt);
  }
}
