import { checkValue } from "../errors";
import { Element, volt, type Mna, type Paths, type StampContext } from "../element";
import { Junction, VT, expLimited, expLimitedSlope, limitJunction } from "./junction";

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

/**
 * Shockley diode, with an exponential reverse breakdown for Zeners that passes `izt` at
 * `vz` with slope resistance `zzt`. `current`: from anode to cathode.
 */
export class Diode extends Element {
  private readonly junction: Junction;
  private readonly bvNvt: number;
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
    this.bvNvt = z ? z.izt * z.zzt : 0;
  }

  paths(): Paths {
    return PATHS;
  }

  override reset(): void {
    this.junction.reset();
    this.lastReverse = 0;
  }

  /** Current and slope at junction voltage `v` (anode − cathode). */
  private evaluate(v: number): [number, number] {
    let i = this.junction.current(v);
    let g = this.junction.slope(v);
    const z = this.params.zener;
    if (z) {
      const u = (-v - z.vz) / this.bvNvt;
      i -= z.izt * (expLimited(u) - Math.exp(-z.vz / this.bvNvt));
      g += (z.izt / this.bvNvt) * expLimitedSlope(u);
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
      const crit = this.bvNvt * Math.log(this.bvNvt / (Math.SQRT2 * z.izt));
      const limited = limitJunction(u, this.lastReverse, this.bvNvt, crit);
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
