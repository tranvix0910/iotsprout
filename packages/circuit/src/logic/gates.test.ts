import { describe, expect, it } from "vitest";
import { evalGate, type GateKind } from "./gates";
import { hcLevel, schmittLevel, schmittThresholds, type Logic } from "./values";

/** Every combination of n binary inputs, as arrays of 0/1. */
const combos = (n: number): (0 | 1)[][] =>
  Array.from({ length: 1 << n }, (_, v) =>
    Array.from({ length: n }, (_, i) => ((v >> i) & 1) as 0 | 1),
  );

// Boolean definitions written out per gate, independent of the implementation.
const truth: Record<GateKind, (b: number[]) => number> = {
  and: (b) => (b.includes(0) ? 0 : 1),
  or: (b) => (b.includes(1) ? 1 : 0),
  nand: (b) => (b.includes(0) ? 1 : 0),
  nor: (b) => (b.includes(1) ? 0 : 1),
  xor: (b) => b.filter((v) => v === 1).length % 2,
  xnor: (b) => 1 - (b.filter((v) => v === 1).length % 2),
  not: (b) => 1 - b[0]!,
};

describe("gates, exhaustive truth tables", () => {
  const cases: [GateKind, number][] = [
    ["not", 1],
    ["xor", 2],
    ["xnor", 2],
    ...(["and", "or", "nand", "nor"] as const).flatMap(
      (k) => [2, 3, 4].map((n) => [k, n]) as [GateKind, number][],
    ),
  ];
  for (const [kind, n] of cases)
    it(`${kind} with ${n} input(s)`, () => {
      for (const inputs of combos(n)) expect(evalGate(kind, inputs)).toBe(truth[kind](inputs));
    });

  it("spot checks from the 74HC datasheet function tables", () => {
    // SN74HC00: H H -> L, any L -> H. SN74HC02: L L -> H. SN74HC86: H L -> H, H H -> L.
    expect(evalGate("nand", [1, 1])).toBe(0);
    expect(evalGate("nand", [0, 1])).toBe(1);
    expect(evalGate("nor", [0, 0])).toBe(1);
    expect(evalGate("nor", [1, 0])).toBe(0);
    expect(evalGate("xor", [1, 0])).toBe(1);
    expect(evalGate("xor", [1, 1])).toBe(0);
  });
});

describe("gates with unknown and floating inputs", () => {
  it("a controlling input decides the output even when another is unknown", () => {
    expect(evalGate("and", [0, "x"])).toBe(0);
    expect(evalGate("nand", ["z", 0, 1])).toBe(1);
    expect(evalGate("or", ["x", 1])).toBe(1);
    expect(evalGate("nor", [1, "z", "x", 0])).toBe(0);
  });

  it("without a controlling input, unknown or floating gives unknown", () => {
    const x: Logic = "x";
    expect(evalGate("and", [1, x])).toBe(x);
    expect(evalGate("or", [0, "z"])).toBe(x);
    expect(evalGate("xor", [1, x])).toBe(x);
    expect(evalGate("xnor", ["z", 0])).toBe(x);
    expect(evalGate("not", ["z"])).toBe(x);
    expect(evalGate("nand", [1, 1, 1, "z"])).toBe(x);
  });

  it("rejects the wrong number of inputs", () => {
    expect(() => evalGate("not", [0, 1])).toThrow();
    expect(() => evalGate("xor", [0, 1, 1])).toThrow();
    expect(() => evalGate("and", [1])).toThrow();
    expect(() => evalGate("or", [1, 1, 1, 1, 1])).toThrow();
  });
});

describe("input levels (SN74HC00: VIH 3.15 V / VIL 1.35 V at 4.5 V, 4.2 / 1.8 V at 6 V)", () => {
  it("reads high at or above VIH, low at or below VIL, unknown between", () => {
    expect(hcLevel(3.15, 4.5)).toBe(1);
    expect(hcLevel(3.14, 4.5)).toBe("x");
    expect(hcLevel(1.35, 4.5)).toBe(0);
    expect(hcLevel(1.36, 4.5)).toBe("x");
    expect(hcLevel(4.2, 6)).toBe(1);
    expect(hcLevel(1.8, 6)).toBe(0);
    expect(hcLevel(3, 6)).toBe("x");
  });
});

describe("74HC14 Schmitt thresholds (SN74HC14 typical values)", () => {
  it("matches the datasheet at 4.5 V and 6 V", () => {
    expect(schmittThresholds(4.5)).toEqual({ rise: 2.5, fall: 1.6 });
    const six = schmittThresholds(6);
    expect(six.rise).toBeCloseTo(3.3, 9);
    expect(six.fall).toBeCloseTo(2.0, 9);
  });

  it("interpolates linearly at 5 V: VT+ = 2.5 + 0.8/3, VT- = 1.6 + 0.4/3", () => {
    const t = schmittThresholds(5);
    expect(t.rise).toBeCloseTo(2.5 + 0.8 / 3, 9);
    expect(t.fall).toBeCloseTo(1.6 + 0.4 / 3, 9);
  });

  it("holds its last level inside the hysteresis band", () => {
    expect(schmittLevel(2.0, 4.5, 0)).toBe(0);
    expect(schmittLevel(2.0, 4.5, 1)).toBe(1);
    expect(schmittLevel(2.51, 4.5, 0)).toBe(1);
    expect(schmittLevel(1.59, 4.5, 1)).toBe(0);
    // An input that was never known stays unknown until it leaves the band.
    expect(schmittLevel(2.0, 4.5, "x")).toBe("x");
    expect(schmittLevel(1.0, 4.5, "x")).toBe(0);
  });
});

describe("74HC14 thresholds at low VCC (SN74HC14 typical: VT+ 1.2 V, VT- 0.6 V at 2 V)", () => {
  it("matches the 2 V row and interpolates between 2 V and 4.5 V", () => {
    const two = schmittThresholds(2);
    expect(two.rise).toBeCloseTo(1.2, 9);
    expect(two.fall).toBeCloseTo(0.6, 9);
    const mid = schmittThresholds(3.25); // halfway between the 2 V and 4.5 V rows
    expect(mid.rise).toBeCloseTo((1.2 + 2.5) / 2, 9);
    expect(mid.fall).toBeCloseTo((0.6 + 1.6) / 2, 9);
  });
});
