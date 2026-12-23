import type { BatteryParams } from "@iotsprout/robot";

/**
 * A battery pack as an open-circuit voltage that depends on state of charge, in series with
 * an internal resistance (the Thevenin model in Plett, "Battery Management Systems", vol. 1,
 * ch. 2, without the RC branch):
 *
 *   V_terminal = cells · OCV(soc) − I · R_internal
 *   d(soc)/dt  = −I / (3.6 · capacity_mAh)          (I in A, t in s)
 *
 * OCV curves per cell are typical datasheet discharge curves at low rate, as tables.
 *
 * Known limits: no RC relaxation (voltage recovers instantly when the load drops), no
 * temperature or ageing effects, capacity does not depend on discharge rate (no Peukert
 * effect), and charging current is ignored.
 */
type Curve = readonly (readonly [soc: number, volts: number])[];

// Per-cell open-circuit voltage versus state of charge.
const OCV: Record<BatteryParams["chemistry"], Curve> = {
  liion: [
    [0, 3.0],
    [0.05, 3.3],
    [0.1, 3.5],
    [0.2, 3.6],
    [0.5, 3.75],
    [0.8, 3.95],
    [0.9, 4.05],
    [1, 4.2],
  ],
  lipo: [
    [0, 3.3],
    [0.05, 3.5],
    [0.1, 3.65],
    [0.2, 3.73],
    [0.5, 3.82],
    [0.8, 4.0],
    [0.9, 4.1],
    [1, 4.2],
  ],
  nimh: [
    [0, 1.0],
    [0.05, 1.15],
    [0.2, 1.22],
    [0.8, 1.28],
    [0.95, 1.35],
    [1, 1.4],
  ],
  alkaline: [
    [0, 0.9],
    [0.2, 1.1],
    [0.5, 1.25],
    [0.8, 1.4],
    [1, 1.55],
  ],
};

export function cellOcv(chemistry: BatteryParams["chemistry"], soc: number): number {
  const c = OCV[chemistry];
  const s = Math.min(1, Math.max(0, soc));
  for (let i = 1; i < c.length; i++) {
    const [s1, v1] = c[i]!;
    const [s0, v0] = c[i - 1]!;
    if (s <= s1) return v0 + ((v1 - v0) * (s - s0)) / (s1 - s0);
  }
  return c.at(-1)![1];
}

export class Battery {
  /** State of charge, 0–1. */
  soc: number;
  /** Current drawn during the last step, A. */
  current = 0;

  constructor(private readonly p: BatteryParams) {
    this.soc = p.charge ?? 1;
  }

  /** Voltage with no load. */
  get openCircuit(): number {
    return this.p.cells * cellOcv(this.p.chemistry, this.soc);
  }

  /** Terminal voltage while delivering `amps` (never below 0). */
  voltage(amps = this.current): number {
    return this.soc <= 0 ? 0 : Math.max(0, this.openCircuit - amps * this.p.internalResistance);
  }

  /** Draws `amps` for `dt` seconds. Negative (charging) current is ignored. */
  drain(amps: number, dt: number): void {
    this.current = Math.max(0, amps);
    this.soc = Math.max(0, this.soc - (this.current * dt) / (3.6 * this.p.capacity));
  }

  /**
   * Adds another load in the same step, after `drain` (rotors after the wheel motors): the
   * current sums, so the next step's voltage sags under both.
   */
  add(amps: number, dt: number): void {
    const a = Math.max(0, amps);
    this.current += a;
    this.soc = Math.max(0, this.soc - (a * dt) / (3.6 * this.p.capacity));
  }
}
