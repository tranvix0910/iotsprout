import { checkValue } from "../errors";
import { Element, volt, type Mna, type Paths, type StampContext } from "../element";
import { Junction } from "./junction";

export interface BjtParams {
  polarity: "npn" | "pnp";
  /** Transport saturation current, A. */
  is: number;
  /** Forward current gain (hFE). */
  bf: number;
  /** Reverse current gain. */
  br: number;
}

/** Ebers–Moll transport currents into the collector and base, and their slopes. */
export interface EbersMoll {
  ic: number;
  ib: number;
  dIcDvbe: number;
  dIcDvbc: number;
  dIbDvbe: number;
  dIbDvbc: number;
}

export function ebersMoll(
  be: Junction,
  bc: Junction,
  p: BjtParams,
  vbe: number,
  vbc: number,
  out: EbersMoll,
): void {
  const iF = be.current(vbe);
  const iR = bc.current(vbc);
  const gF = be.slope(vbe);
  const gR = bc.slope(vbc);
  out.ic = iF - iR - iR / p.br;
  out.ib = iF / p.bf + iR / p.br;
  out.dIcDvbe = gF;
  out.dIcDvbc = -gR * (1 + 1 / p.br);
  out.dIbDvbe = gF / p.bf;
  out.dIbDvbc = gR / p.br;
}

export const checkBjt = (id: string, p: BjtParams): void => {
  checkValue(id, "saturation current", p.is, true);
  checkValue(id, "forward gain", p.bf, true);
  checkValue(id, "reverse gain", p.br, true);
};

/**
 * Writes the currents leaving the collector, base and emitter nodes (rows `c`, `b`, `e` of a
 * nodes × nodes Jacobian) for a transistor whose junction voltages were limited from the guess.
 */
export function writeBjt(
  em: EbersMoll,
  sign: number,
  dvbe: number,
  dvbc: number,
  cols: { c: number; b: number; e: number },
  n: number,
  cur: number[],
  jac: number[],
): void {
  // Linearise around the limited point, then evaluate at the actual guess.
  const ic = em.ic + em.dIcDvbe * dvbe + em.dIcDvbc * dvbc;
  const ib = em.ib + em.dIbDvbe * dvbe + em.dIbDvbc * dvbc;
  cur[cols.c] = sign * ic;
  cur[cols.b] = sign * ib;
  cur[cols.e] = -sign * (ic + ib);
  // vbe = sign·(Vb − Ve), vbc = sign·(Vb − Vc); the signs cancel in the Jacobian.
  const rows: [number, number, number][] = [
    [cols.c, em.dIcDvbe, em.dIcDvbc],
    [cols.b, em.dIbDvbe, em.dIbDvbc],
  ];
  for (const [row, dBe, dBc] of rows) {
    jac[row * n + cols.c] = -dBc;
    jac[row * n + cols.b] = dBe + dBc;
    jac[row * n + cols.e] = -dBe;
  }
  for (const col of [cols.c, cols.b, cols.e]) {
    jac[cols.e * n + col] = -(jac[cols.c * n + col]! + jac[cols.b * n + col]!);
  }
}

const PATHS: Paths = [
  [0, 1],
  [1, 2],
];

/** Ebers–Moll bipolar transistor. Terminals: collector, base, emitter. `current`: into the collector. */
export class Bjt extends Element {
  private readonly be: Junction;
  private readonly bc: Junction;
  private readonly sign: number;
  private readonly em: EbersMoll = { ic: 0, ib: 0, dIcDvbe: 0, dIcDvbc: 0, dIbDvbe: 0, dIbDvbc: 0 };
  private readonly cur = [0, 0, 0];
  private readonly jac = new Array<number>(9).fill(0);

  constructor(
    id: string,
    collector: string,
    base: string,
    emitter: string,
    readonly params: BjtParams,
  ) {
    super(id, [collector, base, emitter]);
    checkBjt(id, params);
    this.be = new Junction(params.is, 1);
    this.bc = new Junction(params.is, 1);
    this.sign = params.polarity === "npn" ? 1 : -1;
  }

  paths(): Paths {
    return PATHS;
  }

  override reset(): void {
    this.be.reset();
    this.bc.reset();
  }

  stamp(m: Mna, ctx: StampContext): void {
    const [c, b, e] = this.nodes as [number, number, number];
    const s = this.sign;
    const vbeX = s * (volt(ctx.x, b) - volt(ctx.x, e));
    const vbcX = s * (volt(ctx.x, b) - volt(ctx.x, c));
    const vbe = this.be.limit(vbeX, ctx.limited);
    const vbc = this.bc.limit(vbcX, ctx.limited);
    ebersMoll(this.be, this.bc, this.params, vbe, vbc, this.em);
    writeBjt(this.em, s, vbeX - vbe, vbcX - vbc, { c: 0, b: 1, e: 2 }, 3, this.cur, this.jac);
    m.nonlinear(this.nodes, ctx.x, this.cur, this.jac);
  }

  current(ctx: StampContext): number {
    const [c, b, e] = this.nodes as [number, number, number];
    const s = this.sign;
    ebersMoll(
      this.be,
      this.bc,
      this.params,
      s * (volt(ctx.x, b) - volt(ctx.x, e)),
      s * (volt(ctx.x, b) - volt(ctx.x, c)),
      this.em,
    );
    return s * this.em.ic;
  }
}
