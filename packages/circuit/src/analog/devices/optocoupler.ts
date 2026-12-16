import { checkValue } from "../errors";
import { Element, volt, type Mna, type Paths, type StampContext } from "../element";
import { checkBjt, ebersMoll, writeBjt, type BjtParams, type EbersMoll } from "./bjt";
import type { DiodeParams } from "./diode";
import { Junction } from "./junction";

export interface OptocouplerParams {
  led: DiodeParams;
  /** Current transfer ratio Ic/If in the active region. */
  ctr: number;
  /** The output NPN phototransistor. */
  transistor: Omit<BjtParams, "polarity">;
}

// Node positions: anode, cathode, collector, emitter, internal base.
const A = 0;
const K = 1;
const C = 2;
const E = 3;
const B = 4;
const N = 5;
const PATHS: Paths = [
  [A, K],
  [C, B],
  [B, E],
];

/**
 * LED driving an NPN phototransistor. The light becomes a photocurrent from collector into
 * the internal base of If·CTR/(β+1), so the active collector current is CTR·If and the
 * transistor saturates like a real one. Terminals: anode, cathode, collector, emitter.
 * `current`: into the collector.
 */
export class Optocoupler extends Element {
  override readonly internalNodes = 1;
  private readonly led: Junction;
  private readonly be: Junction;
  private readonly bc: Junction;
  private readonly bjt: BjtParams;
  private readonly em: EbersMoll = { ic: 0, ib: 0, dIcDvbe: 0, dIcDvbc: 0, dIbDvbe: 0, dIbDvbc: 0 };
  private readonly cur = new Array<number>(N).fill(0);
  private readonly jac = new Array<number>(N * N).fill(0);
  /** Photocurrent per ampere of LED current. */
  private readonly gain: number;

  constructor(
    id: string,
    pins: { anode: string; cathode: string; collector: string; emitter: string },
    readonly params: OptocouplerParams,
  ) {
    super(id, [pins.anode, pins.cathode, pins.collector, pins.emitter]);
    checkValue(id, "LED saturation current", params.led.is, true);
    checkValue(id, "LED emission coefficient", params.led.n, true);
    checkValue(id, "current transfer ratio", params.ctr, true);
    this.bjt = { polarity: "npn", ...params.transistor };
    checkBjt(id, this.bjt);
    this.led = new Junction(params.led.is, params.led.n);
    this.be = new Junction(params.transistor.is, 1);
    this.bc = new Junction(params.transistor.is, 1);
    this.gain = params.ctr / (params.transistor.bf + 1);
  }

  paths(): Paths {
    return PATHS;
  }

  override reset(): void {
    this.led.reset();
    this.be.reset();
    this.bc.reset();
  }

  stamp(m: Mna, ctx: StampContext): void {
    const v = (k: number) => volt(ctx.x, this.nodes[k]!);
    const vakX = v(A) - v(K);
    const vbeX = v(B) - v(E);
    const vbcX = v(B) - v(C);
    const vak = this.led.limit(vakX, ctx.limited);
    const vbe = this.be.limit(vbeX, ctx.limited);
    const vbc = this.bc.limit(vbcX, ctx.limited);
    const jac = this.jac.fill(0);
    const cur = this.cur;

    const gLed = this.led.slope(vak);
    const iLed = this.led.current(vak) + gLed * (vakX - vak);
    cur[A] = iLed;
    cur[K] = -iLed;
    jac[A * N + A] = gLed;
    jac[A * N + K] = -gLed;
    jac[K * N + A] = -gLed;
    jac[K * N + K] = gLed;

    ebersMoll(this.be, this.bc, this.bjt, vbe, vbc, this.em);
    writeBjt(this.em, 1, vbeX - vbe, vbcX - vbc, { c: C, b: B, e: E }, N, cur, jac);

    // Photocurrent leaves the collector node and enters the internal base.
    const iPh = this.gain * Math.max(iLed, 0);
    const gPh = iLed > 0 ? this.gain * gLed : 0;
    cur[C]! += iPh;
    cur[B]! -= iPh;
    jac[C * N + A]! += gPh;
    jac[C * N + K]! -= gPh;
    jac[B * N + A]! -= gPh;
    jac[B * N + K]! += gPh;

    m.nonlinear(this.nodes, ctx.x, cur, jac);
  }

  current(ctx: StampContext): number {
    const v = (k: number) => volt(ctx.x, this.nodes[k]!);
    ebersMoll(this.be, this.bc, this.bjt, v(B) - v(E), v(B) - v(C), this.em);
    return this.em.ic + this.gain * Math.max(this.led.current(v(A) - v(K)), 0);
  }
}
