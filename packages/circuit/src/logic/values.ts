/**
 * A digital level: 0, 1, "x" (unknown: contention, an analog voltage between the input
 * thresholds, or a state that was never set) or "z" (floating: nothing drives the net).
 */
export type Logic = 0 | 1 | "x" | "z";

/** CMOS inputs cannot read a floating net, so "z" reads as unknown. */
export const known = (v: Logic): 0 | 1 | "x" => (v === "z" ? "x" : v);

export const invert = (v: Logic): Logic => {
  const k = known(v);
  return k === "x" ? "x" : ((1 - k) as 0 | 1);
};

// Floating-point slack, so 3.15 V reads as exactly VIH at 4.5 V.
const EPS = 1e-9;

/**
 * Level a 74HC input reads at `volts`. SN74HC00 lists VIH 3.15 V / VIL 1.35 V at VCC 4.5 V and
 * 4.2 V / 1.8 V at 6 V, which is 0.7·VCC and 0.3·VCC; between the two the level is unknown.
 */
export function hcLevel(volts: number, vcc: number): 0 | 1 | "x" {
  if (volts >= 0.7 * vcc - EPS) return 1;
  if (volts <= 0.3 * vcc + EPS) return 0;
  return "x";
}

/**
 * Typical 74HC14 switching thresholds from the SN74HC14 table: VT+ 1.2 / 2.5 / 3.3 V and
 * VT- 0.6 / 1.6 / 2.0 V at VCC 2 / 4.5 / 6 V. Linear between rows, and along the end segments
 * outside 2–6 V (outside the operating range).
 */
const SCHMITT: [vcc: number, rise: number, fall: number][] = [
  [2, 1.2, 0.6],
  [4.5, 2.5, 1.6],
  [6, 3.3, 2.0],
];

export function schmittThresholds(vcc: number): { rise: number; fall: number } {
  const i = vcc < SCHMITT[1]![0] ? 0 : 1;
  const [v0, r0, f0] = SCHMITT[i]!;
  const [v1, r1, f1] = SCHMITT[i + 1]!;
  const k = (vcc - v0) / (v1 - v0);
  return { rise: r0 + (r1 - r0) * k, fall: f0 + (f1 - f0) * k };
}

/** A Schmitt input: switches high at VT+, low at VT-, and keeps `prev` in between. */
export function schmittLevel(volts: number, vcc: number, prev: Logic): 0 | 1 | "x" {
  const { rise, fall } = schmittThresholds(vcc);
  if (volts >= rise - EPS) return 1;
  if (volts <= fall + EPS) return 0;
  return known(prev);
}
