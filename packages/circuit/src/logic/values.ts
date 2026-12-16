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
 * Typical 74HC14 switching thresholds (SN74HC14: VT+ 2.5 V and VT- 1.6 V at 4.5 V, 3.3 V and
 * 2.0 V at 6 V), linear in VCC between those points and extrapolated outside them.
 */
export function schmittThresholds(vcc: number): { rise: number; fall: number } {
  const k = (vcc - 4.5) / 1.5;
  return { rise: 2.5 + 0.8 * k, fall: 1.6 + 0.4 * k };
}

/** A Schmitt input: switches high at VT+, low at VT-, and keeps `prev` in between. */
export function schmittLevel(volts: number, vcc: number, prev: Logic): 0 | 1 | "x" {
  const { rise, fall } = schmittThresholds(vcc);
  if (volts >= rise - EPS) return 1;
  if (volts <= fall + EPS) return 0;
  return known(prev);
}
