/** Thermal voltage kT/q at 25 °C, the temperature datasheets quote. */
export const VT = 0.025693;
/** Conductance added across every junction so an off junction still conducts a little. */
export const GMIN_JUNCTION = 1e-12;

/** exp(x), continued as a straight line above x = 80 so a wild Newton guess cannot overflow. */
export function expLimited(x: number): number {
  return x > 80 ? Math.exp(80) * (1 + x - 80) : Math.exp(x);
}
/** Derivative of `expLimited`. */
export function expLimitedSlope(x: number): number {
  return Math.exp(Math.min(x, 80));
}

/** Voltage above which a junction's current grows too fast for an unguarded Newton step. */
export const criticalVoltage = (is: number, nvt: number): number =>
  nvt * Math.log(nvt / (Math.SQRT2 * is));

/**
 * Limits how far a junction voltage may move in one Newton iteration above the critical
 * voltage: the step is replaced by the logarithm of the current it would have caused. This
 * is the standard junction-limiting idea from the SPICE literature (Nagel, 1975).
 */
export function limitJunction(vNew: number, vOld: number, nvt: number, vCrit: number): number {
  if (vNew <= vCrit || Math.abs(vNew - vOld) <= 2 * nvt) return vNew;
  if (vOld > 0) {
    const arg = 1 + (vNew - vOld) / nvt;
    return arg > 0 ? vOld + nvt * Math.log(arg) : vCrit;
  }
  return nvt * Math.log(vNew / nvt);
}

/** A pn junction whose last voltage is remembered for step limiting. */
export class Junction {
  private last = 0;
  readonly nvt: number;
  readonly vCrit: number;

  constructor(
    readonly is: number,
    n: number,
  ) {
    this.nvt = n * VT;
    this.vCrit = criticalVoltage(is, this.nvt);
  }

  reset(): void {
    this.last = 0;
  }

  /** Limited version of `v`; calls `onLimit` when it had to clip. */
  limit(v: number, onLimit: () => void): number {
    const limited = limitJunction(v, this.last, this.nvt, this.vCrit);
    if (limited !== v) onLimit();
    this.last = limited;
    return limited;
  }

  current(v: number): number {
    return this.is * (expLimited(v / this.nvt) - 1) + GMIN_JUNCTION * v;
  }

  slope(v: number): number {
    return (this.is / this.nvt) * expLimitedSlope(v / this.nvt) + GMIN_JUNCTION;
  }
}
