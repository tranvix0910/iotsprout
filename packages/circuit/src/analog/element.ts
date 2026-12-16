import { AnalogError } from "./errors";

/** Index of the ground node. Stamps into ground rows and columns are dropped. */
export const GROUND = -1;

/** Everything a device sees while it stamps itself for one Newton iteration. */
export interface StampContext {
  /** Present Newton guess: node voltages, then branch currents. */
  readonly x: Float64Array;
  /** Accepted solution at the previous time point (all zero before the first). */
  readonly prev: Float64Array;
  /** Time step in seconds; 0 while solving the DC operating point. */
  readonly dt: number;
  /** Time of the point being solved, in seconds. */
  readonly time: number;
  /** Source-stepping factor in [0, 1] applied to independent sources. */
  readonly scale: number;
  /** A device clipped its junction voltage this iteration, so the solve has not settled. */
  limited(): void;
}

export interface AnalogWarning {
  code: "reverse-polarity";
  element: string;
  message: string;
}

/** Node pairs (positions in `Element.nodes`) joined by a DC path, for the floating check. */
export type Paths = readonly (readonly [number, number])[];

/**
 * One device in the circuit. `terminals` are the net names it connects to; the solver fills
 * `nodes` (terminals, then `internalNodes` private nodes) and `branches` before solving.
 */
export abstract class Element {
  readonly terminals: readonly string[];
  /** Private nodes inside the device (for example an optocoupler's base). */
  readonly internalNodes: number = 0;
  /** Extra unknowns this device adds: currents through voltage sources and inductors. */
  readonly branchCount: number = 0;
  nodes: number[] = [];
  branches: number[] = [];

  constructor(
    readonly id: string,
    terminals: readonly string[],
  ) {
    this.terminals = terminals;
  }

  /** DC paths through the device. `dc` is false during transient steps. */
  abstract paths(dc: boolean): Paths;
  /** True when the device only ties its nodes weakly (a high-impedance input). */
  isWeak(): boolean {
    return false;
  }
  abstract stamp(m: Mna, ctx: StampContext): void;
  /** The device's main current at the solution in `ctx.x`, in amperes; see each device. */
  abstract current(ctx: StampContext): number;
  warnings(_ctx: StampContext): AnalogWarning[] {
    return [];
  }
  /** Forget per-solve state (junction voltages used for step limiting). */
  reset(): void {}
}

export const volt = (x: Float64Array, node: number): number => (node < 0 ? 0 : x[node]!);

/** The modified nodal analysis system A·x = z, dense and preallocated. */
export class Mna {
  readonly A: Float64Array;
  readonly z: Float64Array;

  constructor(readonly n: number) {
    this.A = new Float64Array(n * n);
    this.z = new Float64Array(n);
  }

  clear(): void {
    this.A.fill(0);
    this.z.fill(0);
  }

  add(row: number, col: number, value: number): void {
    if (row >= 0 && col >= 0) this.A[row * this.n + col]! += value;
  }

  rhs(row: number, value: number): void {
    if (row >= 0) this.z[row]! += value;
  }

  conductance(a: number, b: number, g: number): void {
    this.add(a, a, g);
    this.add(b, b, g);
    this.add(a, b, -g);
    this.add(b, a, -g);
  }

  /** A current source pushing `amps` out of node `a`, through itself, into node `b`. */
  currentSource(a: number, b: number, amps: number): void {
    this.rhs(a, -amps);
    this.rhs(b, amps);
  }

  /** A voltage source on branch `j`: V(pos) − V(neg) − r·i = volts; i flows pos → neg inside. */
  voltageSource(j: number, pos: number, neg: number, volts: number, r = 0): void {
    this.add(pos, j, 1);
    this.add(neg, j, -1);
    this.add(j, pos, 1);
    this.add(j, neg, -1);
    if (r) this.add(j, j, -r);
    this.rhs(j, volts);
  }

  /**
   * Linearised nonlinear device. `current[k]` is the current leaving node `nodes[k]` into the
   * device at the guess `x`; `jac[k * nodes.length + l]` is its derivative by V(nodes[l]).
   */
  nonlinear(
    nodes: readonly number[],
    x: Float64Array,
    current: ArrayLike<number>,
    jac: ArrayLike<number>,
  ): void {
    const n = nodes.length;
    for (let k = 0; k < n; k++) {
      const row = nodes[k]!;
      if (row < 0) continue;
      let constant = current[k]!;
      for (let l = 0; l < n; l++) {
        const g = jac[k * n + l]!;
        if (g === 0) continue;
        const col = nodes[l]!;
        this.add(row, col, g);
        constant -= g * volt(x, col);
      }
      this.rhs(row, -constant);
    }
  }
}

/**
 * Solves A·x = z in place by LU with partial pivoting. Returns the unknown (column) whose
 * pivot vanished, or −1 on success. Rows and then columns are first scaled so each has a
 * largest entry of 1: a high-impedance node (1e-7 S) beside an ideal op-amp (1e9 S) is badly
 * scaled but solvable, and only after equilibration does a small pivot mean "singular". A
 * scaled pivot below 1e-13 counts as zero.
 */
export function luSolve(n: number, A: Float64Array, z: Float64Array, out: Float64Array): number {
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = 0; j < n; j++) m = Math.max(m, Math.abs(A[i * n + j]!));
    if (!(m > 0)) return i;
    for (let j = 0; j < n; j++) A[i * n + j]! /= m;
    z[i]! /= m;
  }
  const col = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    let m = 0;
    for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(A[i * n + j]!));
    if (!(m > 0)) return j;
    col[j] = m;
    for (let i = 0; i < n; i++) A[i * n + j]! /= m;
  }
  for (let k = 0; k < n; k++) {
    let p = k;
    let best = Math.abs(A[k * n + k]!);
    for (let i = k + 1; i < n; i++) {
      const v = Math.abs(A[i * n + k]!);
      if (v > best) {
        best = v;
        p = i;
      }
    }
    if (!(best > 1e-13)) return k;
    if (p !== k) {
      for (let j = 0; j < n; j++) {
        const t = A[k * n + j]!;
        A[k * n + j] = A[p * n + j]!;
        A[p * n + j] = t;
      }
      const t = z[k]!;
      z[k] = z[p]!;
      z[p] = t;
    }
    const pivot = A[k * n + k]!;
    for (let i = k + 1; i < n; i++) {
      const f = A[i * n + k]! / pivot;
      if (f === 0) continue;
      A[i * n + k] = 0;
      for (let j = k + 1; j < n; j++) A[i * n + j]! -= f * A[k * n + j]!;
      z[i]! -= f * z[k]!;
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = z[i]!;
    for (let j = i + 1; j < n; j++) s -= A[i * n + j]! * out[j]!;
    out[i] = s / A[i * n + i]!;
  }
  for (let j = 0; j < n; j++) out[j]! /= col[j]!;
  return -1;
}

export const notConverged = (message: string): AnalogError =>
  new AnalogError("no-convergence", message);
