import { checkValue } from "../errors";
import { Element, volt, type Mna, type Paths, type StampContext } from "../element";

export interface OpAmpParams {
  /** Open-loop DC gain, V/V. */
  gain: number;
  /** Output resistance, Ω. */
  rout: number;
  /** How far below V+ and above V− the output can swing, V. */
  headroomHigh: number;
  headroomLow: number;
}

// Node positions: plus, minus, out, vPos, vNeg, ground.
const OUT_PATH: Paths = [[2, 5]];
/** Largest move of the op-amp output, as a fraction of its half swing, per Newton iteration. */
const T_STEP = 0.5;

/**
 * Behavioural op-amp. The output is `gain·(V+ − V−)` around the middle of its swing, bent
 * smoothly (tanh) into the limits set by the supply pins less the headroom, behind `rout`.
 * Inputs draw no current. The output current is referenced to ground, not drawn from the
 * supply pins. `current`: out of the output pin.
 */
export class OpAmp extends Element {
  private readonly cur = new Array<number>(6).fill(0);
  private readonly jac = new Array<number>(36).fill(0);
  private lastU = 0;

  constructor(
    id: string,
    pins: { plus: string; minus: string; out: string; vPos: string; vNeg: string },
    readonly params: OpAmpParams,
  ) {
    super(id, [pins.plus, pins.minus, pins.out, pins.vPos, pins.vNeg, "0"]);
    checkValue(id, "gain", params.gain, true);
    checkValue(id, "output resistance", params.rout, true);
    checkValue(id, "high headroom", params.headroomHigh);
    checkValue(id, "low headroom", params.headroomLow);
  }

  paths(): Paths {
    return OUT_PATH;
  }

  /**
   * Target output voltage and its slopes by V(plus), V(minus), V(vPos), V(vNeg). With
   * `limit`, tanh(u) (u = gain·Vd/half, the output as a fraction of its half swing) moves at
   * most `T_STEP` per Newton iteration: in saturation the slope is almost zero, and an
   * unguarded step flips the output from rail to rail. A move deeper into the same rail is
   * free. Returns the evaluated differential voltage last.
   */
  private target(
    x: Float64Array,
    limit?: () => void,
  ): [number, number, number, number, number, number] {
    const v = (k: number) => volt(x, this.nodes[k]!);
    const p = this.params;
    const high = v(3) - p.headroomHigh;
    const low = v(4) + p.headroomLow;
    const vd = v(0) - v(1);
    if (high - low < 2e-3) {
      // No usable supply: the output sits at the low limit.
      return [low, 0, 0, 0, 1, vd];
    }
    const mid = (high + low) / 2;
    const half = (high - low) / 2;
    let u = (p.gain * vd) / half;
    if (limit) {
      const tOld = Math.tanh(this.lastU);
      const tNew = Math.tanh(u);
      if (Math.abs(tNew - tOld) > T_STEP) {
        u = Math.atanh(tOld + Math.sign(tNew - tOld) * T_STEP);
        limit();
      }
      this.lastU = u;
    }
    const t = Math.tanh(u);
    const sech2 = 1 - t * t;
    const dIn = p.gain * sech2;
    const dHalf = t - u * sech2;
    return [mid + half * t, dIn, -dIn, 0.5 + 0.5 * dHalf, 0.5 - 0.5 * dHalf, (u * half) / p.gain];
  }

  override reset(): void {
    this.lastU = 0;
  }

  stamp(m: Mna, ctx: StampContext): void {
    const [vt, dPlus, dMinus, dPos, dNeg, vdEval] = this.target(ctx.x, ctx.limited);
    const g = 1 / this.params.rout;
    // Linearised at the limited point, evaluated at the guess.
    const vd = volt(ctx.x, this.nodes[0]!) - volt(ctx.x, this.nodes[1]!);
    const i = (volt(ctx.x, this.nodes[2]!) - vt - dPlus * (vd - vdEval)) * g;
    this.cur[2] = i;
    this.cur[5] = -i;
    const row = (r: number, s: number) => {
      this.jac[r * 6 + 0] = -s * dPlus * g;
      this.jac[r * 6 + 1] = -s * dMinus * g;
      this.jac[r * 6 + 2] = s * g;
      this.jac[r * 6 + 3] = -s * dPos * g;
      this.jac[r * 6 + 4] = -s * dNeg * g;
    };
    row(2, 1);
    row(5, -1);
    m.nonlinear(this.nodes, ctx.x, this.cur, this.jac);
  }

  current(ctx: StampContext): number {
    return (this.target(ctx.x)[0] - volt(ctx.x, this.nodes[2]!)) / this.params.rout;
  }
}

export interface RegulatorParams {
  /** "positive" regulates OUT above REF, "negative" (79xx) below it. */
  polarity: "positive" | "negative";
  /** Output relative to the reference pin (GND, or ADJ for the LM317), V. */
  vout: number;
  /** Minimum input-to-output difference, V. */
  dropout: number;
  /** Current out of the reference pin: quiescent current (78xx/79xx) or ADJ current (LM317), A. */
  iref: number;
  /** Output resistance, Ω. */
  rout: number;
}

/** Smooth min/max with a 10 mV corner, so Newton sees a continuous slope. */
const CORNER = 0.01;
const smoothMin = (a: number, b: number) => (a + b - Math.hypot(a - b, CORNER)) / 2;
const smoothMinSlopeB = (a: number, b: number) => (1 + (a - b) / Math.hypot(a - b, CORNER)) / 2;
const smoothMax0 = (a: number) => (a + Math.hypot(a, CORNER)) / 2;
const smoothMax0Slope = (a: number) => (1 + a / Math.hypot(a, CORNER)) / 2;

const REG_PATHS: Paths = [[2, 1]];

/**
 * The pass element only sources: its current is Ic·ln(1 + e^(g·d/Ic)) for d = target − output,
 * a softplus with a 100 µA corner. It is g·d once the load draws well over 100 µA and dies off
 * exponentially when the output is pulled above the target, so a regulator never sinks current
 * into its input. An unloaded output (only GMIN) sits about 20·Ic·rout above its set point,
 * a few µV.
 */
const PASS_CORNER_AMPS = 1e-4;
const softplus = (u: number) => (u > 30 ? u : Math.log1p(Math.exp(u)));
const sigmoid = (u: number) => 1 / (1 + Math.exp(-u));
/** Quiescent and ADJ currents fade in over the first volts of input: 1 − e^(−Vin/0.5 V). */
const POWER_SCALE = 0.5;

/**
 * Three-terminal linear regulator: OUT − REF aims at min(vout, IN − REF − dropout), never below
 * 0, behind `rout`, and the output only sources current. The load current comes from IN;
 * `iref` flows out of REF and is drawn from IN as well, only while IN is powered. Terminals:
 * input, ref, output. `current`: out of the output pin.
 */
export class Regulator extends Element {
  private readonly sign: number;
  private readonly cur = [0, 0, 0];
  private readonly jac = new Array<number>(9).fill(0);

  constructor(
    id: string,
    pins: { input: string; ref: string; output: string },
    readonly params: RegulatorParams,
  ) {
    super(id, [pins.input, pins.ref, pins.output]);
    checkValue(id, "output voltage", params.vout, true);
    checkValue(id, "dropout", params.dropout, true);
    checkValue(id, "reference current", params.iref);
    checkValue(id, "output resistance", params.rout, true);
    this.sign = params.polarity === "positive" ? 1 : -1;
  }

  paths(): Paths {
    return REG_PATHS;
  }

  /**
   * Pass current (sign-corrected, ≥ 0) and its slopes by V(in), V(ref), V(out); then the
   * powered fraction of `iref` and its slope by the relative input.
   */
  private evaluate(x: Float64Array): [number, number, number, number, number, number] {
    const [i, r, o] = this.nodes as [number, number, number];
    const s = this.sign;
    const p = this.params;
    const vin = s * (volt(x, i) - volt(x, r));
    const room = vin - p.dropout;
    const capped = smoothMin(p.vout, room);
    const target = smoothMax0(capped);
    const slope = smoothMax0Slope(capped) * smoothMinSlopeB(p.vout, room);
    const d = target - s * (volt(x, o) - volt(x, r));
    const g = 1 / p.rout;
    const pass = PASS_CORNER_AMPS * softplus((g * d) / PASS_CORNER_AMPS);
    const G = g * sigmoid((g * d) / PASS_CORNER_AMPS);
    // dd/dV(in) = s·slope, dd/dV(ref) = s·(1 − slope), dd/dV(out) = −s.
    const powered = vin > 0 ? 1 - Math.exp(-vin / POWER_SCALE) : 0;
    const dPowered = vin > 0 ? Math.exp(-vin / POWER_SCALE) / POWER_SCALE : 0;
    return [pass, G * slope, G * (1 - slope), -G, powered, dPowered];
  }

  stamp(m: Mna, ctx: StampContext): void {
    const s = this.sign;
    const [pass, dIn, dRef, dOut, powered, dPowered] = this.evaluate(ctx.x);
    const iref = this.params.iref;
    // Currents leaving each node into the regulator: IN feeds the pass element and iref,
    // OUT receives the pass current, REF receives iref.
    this.cur[0] = s * (pass + iref * powered);
    this.cur[1] = -s * iref * powered;
    this.cur[2] = -s * pass;
    // s² = 1, so the polarity cancels in every slope.
    const q = iref * dPowered;
    const jac = this.jac;
    jac[0] = dIn + q;
    jac[1] = dRef - q;
    jac[2] = dOut;
    jac[3] = -q;
    jac[4] = q;
    jac[5] = 0;
    jac[6] = -dIn;
    jac[7] = -dRef;
    jac[8] = -dOut;
    m.nonlinear(this.nodes, ctx.x, this.cur, jac);
  }

  current(ctx: StampContext): number {
    return this.sign * this.evaluate(ctx.x)[0];
  }
}
