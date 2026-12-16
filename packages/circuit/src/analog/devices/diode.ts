import { checkValue } from "../errors";
import { Element, volt, type Mna, type Paths, type StampContext } from "../element";
import { Junction, VT, limitJunction } from "./junction";

export interface DiodeParams {
  /** Saturation current, A. */
  is: number;
  /** Emission coefficient. */
  n: number;
  /** Reverse breakdown (Zener): voltage at the test current `izt`, its current and slope. */
  zener?: { vz: number; izt: number; zzt: number };
}

/** Fits `is` and `n` through two points on a datasheet's forward curve. */
export function diodeFromPoints(v1: number, i1: number, v2: number, i2: number): DiodeParams {
  const nvt = (v2 - v1) / Math.log(i2 / i1);
  return { is: i1 / Math.exp(v1 / nvt), n: nvt / VT };
}

const PATHS: Paths = [[0, 1]];

/** Breakdown junction slope, V: emission coefficient 2, so the knee is sharp. */
const NBV = 2 * VT;

/** Lambert W of e^L (the w > 0 with w + ln w = L), by bounded Newton iteration. */
function lambertWExp(L: number): number {
  if (L < -30) return Math.exp(L);
  let w = L > 1 ? L - Math.log(L) : Math.exp(L);
  for (let k = 0; k < 40; k++) {
    const step = (w + Math.log(w) - L) / (1 + 1 / w);
    w = Math.max(w - step, w / 10);
    if (Math.abs(step) <= 1e-14 * w) break;
  }
  return w;
}

/**
 * Shockley diode. A Zener adds a reverse breakdown: a junction of slope `NBV` in series with
 * rz = ZZT − NBV/IZT, so it passes IZT at VZ with dynamic impedance ZZT there and keeps a sharp
 * knee below it. The series current has the closed form Ib = (NBV/rz)·W((rz·IZT/NBV)·e^((Vr −
 * Vk)/NBV)) with Vk = VZ − rz·IZT. `current`: from anode to cathode.
 */
export class Diode extends Element {
  private readonly junction: Junction;
  /** Breakdown series resistance and knee voltage (see the class comment). */
  private readonly rz: number;
  private readonly vk: number;
  /** Breakdown current at 0 V, subtracted so the diode passes nothing at 0 V. */
  private readonly ib0: number;
  private lastReverse = 0;
  private readonly cur = [0, 0];
  private readonly jac = [0, 0, 0, 0];

  constructor(
    id: string,
    anode: string,
    cathode: string,
    readonly params: DiodeParams,
  ) {
    super(id, [anode, cathode]);
    checkValue(id, "saturation current", params.is, true);
    checkValue(id, "emission coefficient", params.n, true);
    this.junction = new Junction(params.is, params.n);
    const z = params.zener;
    if (z) {
      checkValue(id, "Zener voltage", z.vz, true);
      checkValue(id, "Zener test current", z.izt, true);
      checkValue(id, "Zener impedance", z.zzt, true);
    }
    this.rz = z ? Math.max(z.zzt - NBV / z.izt, z.zzt * 0.01) : 0;
    this.vk = z ? z.vz - this.rz * z.izt : 0;
    this.ib0 = z ? this.breakdown(0)[0] : 0;
  }

  paths(): Paths {
    return PATHS;
  }

  override reset(): void {
    this.junction.reset();
    this.lastReverse = 0;
  }

  /** Breakdown current (cathode to anode) at reverse voltage `vr`, and its slope by `vr`. */
  private breakdown(vr: number): [number, number] {
    const z = this.params.zener!;
    const L = Math.log((this.rz * z.izt) / NBV) + (vr - this.vk) / NBV;
    const ib = (NBV / this.rz) * lambertWExp(L);
    return [ib, 1 / (NBV / ib + this.rz)];
  }

  /** Current and slope at junction voltage `v` (anode − cathode). */
  private evaluate(v: number): [number, number] {
    let i = this.junction.current(v);
    let g = this.junction.slope(v);
    if (this.params.zener) {
      const [ib, gb] = this.breakdown(-v);
      i -= ib - this.ib0;
      g += gb;
    }
    return [i, g];
  }

  stamp(m: Mna, ctx: StampContext): void {
    const [a, k] = this.nodes as [number, number];
    const vx = volt(ctx.x, a) - volt(ctx.x, k);
    let v = this.junction.limit(vx, ctx.limited);
    const z = this.params.zener;
    if (z && v < 0) {
      // Limit the breakdown side the same way, measured from the Zener voltage.
      const u = -v - z.vz;
      // Above the knee the series rz makes the current linear, so only the knee needs a guard.
      const crit = NBV * Math.log(NBV / (Math.SQRT2 * z.izt));
      const limited = limitJunction(u, this.lastReverse, NBV, crit);
      if (limited !== u) ctx.limited();
      this.lastReverse = limited;
      v = -limited - z.vz;
    }
    const [i, g] = this.evaluate(v);
    const atX = i + g * (vx - v);
    this.cur[0] = atX;
    this.cur[1] = -atX;
    this.jac[0] = g;
    this.jac[1] = -g;
    this.jac[2] = -g;
    this.jac[3] = g;
    m.nonlinear(this.nodes, ctx.x, this.cur, this.jac);
  }

  current(ctx: StampContext): number {
    return this.evaluate(volt(ctx.x, this.nodes[0]!) - volt(ctx.x, this.nodes[1]!))[0];
  }
}
