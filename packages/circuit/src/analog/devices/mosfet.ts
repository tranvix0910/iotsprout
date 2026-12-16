import { checkValue } from "../errors";
import { Element, volt, type Mna, type Paths, type StampContext } from "../element";
import { GMIN_JUNCTION } from "./junction";

export interface MosfetParams {
  polarity: "n" | "p";
  /** Threshold voltage magnitude, V. */
  vth: number;
  /** Transconductance parameter K in Id = K·(Vov·Vds − Vds²/2), A/V². RDS(on) ≈ 1/(K·Vov). */
  k: number;
}

/** Square-law drain current for vds ≥ 0, with its slopes by vgs and vds. */
function squareLaw(p: MosfetParams, vgs: number, vds: number): [number, number, number] {
  const vov = vgs - p.vth;
  if (vov <= 0) return [0, 0, 0];
  if (vds < vov) return [p.k * (vov * vds - (vds * vds) / 2), p.k * vds, p.k * (vov - vds)];
  return [(p.k / 2) * vov * vov, p.k * vov, 0];
}

const PATHS: Paths = [[0, 2]];

/**
 * Enhancement MOSFET, square-law (Shichman–Hodges) and symmetric in drain and source. No body
 * diode, capacitances or channel-length modulation. Terminals: drain, gate, source.
 * `current`: into the drain.
 */
export class Mosfet extends Element {
  private readonly sign: number;
  private readonly cur = [0, 0, 0];
  private readonly jac = new Array<number>(9).fill(0);

  constructor(
    id: string,
    drain: string,
    gate: string,
    source: string,
    readonly params: MosfetParams,
  ) {
    super(id, [drain, gate, source]);
    checkValue(id, "threshold voltage", params.vth, true);
    checkValue(id, "K", params.k, true);
    this.sign = params.polarity === "n" ? 1 : -1;
  }

  /** The gate is insulated: only drain–source conducts. */
  paths(): Paths {
    return PATHS;
  }

  /** Current into the drain, and its slopes by V(drain), V(gate), V(source). */
  private evaluate(x: Float64Array): [number, number, number, number] {
    const [d, g, s] = this.nodes as [number, number, number];
    const p = this.sign;
    const vd = volt(x, d);
    const vg = volt(x, g);
    const vs = volt(x, s);
    const forward = p * (vd - vs) >= 0;
    // When reversed, the terminal at the lower (n) or higher (p) potential acts as source.
    const [hi, lo] = forward ? [vd, vs] : [vs, vd];
    const [id, gm, gds] = squareLaw(this.params, p * (vg - lo), p * (hi - lo));
    // p·id flows hi → lo inside the device; its slopes by V(hi), V(gate), V(lo):
    const dHi = gds;
    const dLo = -gm - gds;
    const leak = GMIN_JUNCTION * (vd - vs);
    if (forward) return [p * id + leak, dHi + GMIN_JUNCTION, gm, dLo - GMIN_JUNCTION];
    // Drain is `lo`: the drain current is the negative of the hi → lo current.
    return [-p * id + leak, -dLo + GMIN_JUNCTION, -gm, -dHi - GMIN_JUNCTION];
  }

  stamp(m: Mna, ctx: StampContext): void {
    const [i, dd, dg, ds] = this.evaluate(ctx.x);
    this.cur[0] = i;
    this.cur[1] = 0;
    this.cur[2] = -i;
    this.jac[0] = dd;
    this.jac[1] = dg;
    this.jac[2] = ds;
    this.jac[6] = -dd;
    this.jac[7] = -dg;
    this.jac[8] = -ds;
    m.nonlinear(this.nodes, ctx.x, this.cur, this.jac);
  }

  current(ctx: StampContext): number {
    return this.evaluate(ctx.x)[0];
  }
}
