import { describe, expect, it } from "vitest";
import {
  AnalogError,
  Circuit,
  Transient,
  capacitor,
  diode,
  DIODES,
  inductor,
  isource,
  mcuPin,
  OPAMPS,
  opamp,
  resistor,
  solveDc,
  vsource,
} from "./index";

const errorOf = (fn: () => unknown): AnalogError => {
  try {
    fn();
  } catch (e) {
    if (e instanceof AnalogError) return e;
    throw e;
  }
  throw new Error("expected an AnalogError");
};

describe("DC operating point", () => {
  it("solves a resistor divider: 10 V across 1 kΩ + 1 kΩ gives 5 V and 5 mA", () => {
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", 10));
    c.add(resistor("R1", "in", "out", 1000));
    c.add(resistor("R2", "out", "gnd", 1000));
    const r = solveDc(c);
    // Within 1 µV: every node has 1e-12 S to ground (GMIN), as in SPICE.
    expect(r.v("out")).toBeCloseTo(5, 6);
    expect(r.v("in")).toBeCloseTo(10, 9);
    expect(r.i("V1")).toBeCloseTo(0.005, 9);
    expect(r.i("R1")).toBeCloseTo(0.005, 9);
  });

  it("solves an unequal divider: 12 V, 2.2 kΩ over 3.3 kΩ gives 7.2 V", () => {
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", 12));
    c.add(resistor("R1", "in", "out", 2200));
    c.add(resistor("R2", "out", "0", 3300));
    expect(solveDc(c).v("out")).toBeCloseTo((12 * 3300) / 5500, 6);
  });

  it("drives a current source into a resistor: 2 mA into 1 kΩ gives 2 V", () => {
    const c = new Circuit();
    c.add(isource("I1", "0", "n", 0.002));
    c.add(resistor("R1", "n", "0", 1000));
    expect(solveDc(c).v("n")).toBeCloseTo(2, 6);
  });

  it("treats an inductor as a short and a capacitor as open in DC", () => {
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", 5));
    c.add(inductor("L1", "in", "a", 0.01));
    c.add(resistor("R1", "a", "0", 100));
    c.add(capacitor("C1", "a", "0", 1e-6));
    const r = solveDc(c);
    expect(r.v("a")).toBeCloseTo(5, 9);
    expect(r.i("L1")).toBeCloseTo(0.05, 9);
    expect(r.i("C1")).toBe(0);
  });
});

describe("transient", () => {
  it("charges an RC (1 kΩ, 1 µF, τ = 1 ms) along 5·(1 − e^(−t/τ))", () => {
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", 5));
    c.add(resistor("R1", "in", "out", 1000));
    c.add(capacitor("C1", "out", "0", 1e-6));
    const sim = new Transient(c, { initial: "zero" });
    const dt = 1e-5;
    const samples = new Map<number, number>();
    for (let k = 1; k <= 500; k++) {
      const r = sim.step(dt);
      if (k % 100 === 0) samples.set(k / 100, r.v("out"));
    }
    for (const [tau, v] of samples) {
      expect(Math.abs(v - 5 * (1 - Math.exp(-tau)))).toBeLessThan(0.02);
    }
    expect(sim.time).toBeCloseTo(5e-3, 12);
  });

  it("raises the current in an RL (100 Ω, 10 mH, τ = 0.1 ms) along 50 mA·(1 − e^(−t/τ))", () => {
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", 5));
    c.add(resistor("R1", "in", "a", 100));
    c.add(inductor("L1", "a", "0", 0.01));
    const sim = new Transient(c, { initial: "zero" });
    let r = sim.step(1e-6);
    for (let k = 2; k <= 100; k++) r = sim.step(1e-6);
    expect(Math.abs(r.i("L1") - 0.05 * (1 - Math.exp(-1)))).toBeLessThan(0.0005);
    for (let k = 101; k <= 500; k++) r = sim.step(1e-6);
    expect(Math.abs(r.i("L1") - 0.05 * (1 - Math.exp(-5)))).toBeLessThan(0.0005);
  });

  it("starts from the DC operating point by default, so a settled RC stays put", () => {
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", 5));
    c.add(resistor("R1", "in", "out", 1000));
    c.add(capacitor("C1", "out", "0", 1e-6));
    const sim = new Transient(c);
    expect(sim.step(1e-4).v("out")).toBeCloseTo(5, 6);
  });

  it("is deterministic: two identical runs give identical numbers", () => {
    const run = () => {
      const c = new Circuit();
      c.add(vsource("V1", "in", "0", (t) => 5 * Math.sin(2 * Math.PI * 1000 * t)));
      c.add(resistor("R1", "in", "a", 1000));
      c.add(diode("D1", "a", "0", DIODES["1N4148"]));
      const sim = new Transient(c, { initial: "zero" });
      const out: number[] = [];
      for (let k = 0; k < 200; k++) out.push(sim.step(1e-5).v("a"));
      return out;
    };
    expect(run()).toEqual(run());
  });
});

describe("errors instead of hangs or NaN", () => {
  it("reports two different voltage sources in parallel as singular", () => {
    const c = new Circuit();
    c.add(vsource("V1", "a", "0", 5));
    c.add(vsource("V2", "a", "0", 3));
    const e = errorOf(() => solveDc(c));
    expect(e.code).toBe("singular");
    expect(e.message).toMatch(/V1|V2/);
  });

  it("reports a part with no path to ground as floating and names its nodes", () => {
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", 5));
    c.add(resistor("R1", "in", "0", 1000));
    c.add(resistor("R2", "x", "y", 1000));
    const e = errorOf(() => solveDc(c));
    expect(e.code).toBe("floating");
    expect(e.nodes).toEqual(["x", "y"]);
  });

  it("reports a node reached only through a capacitor as floating in DC", () => {
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", 5));
    c.add(capacitor("C1", "in", "x", 1e-6));
    c.add(capacitor("C2", "x", "0", 1e-6));
    expect(errorOf(() => solveDc(c)).code).toBe("floating");
  });

  it("reports a circuit that does not converge within the iteration limit", () => {
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", 50));
    c.add(resistor("R1", "in", "a", 1));
    c.add(diode("D1", "a", "0", DIODES["1N4007"]));
    const e = errorOf(() => solveDc(c, { maxIterations: 2 }));
    expect(e.code).toBe("no-convergence");
  });

  it("rejects non-finite or non-positive part values when they are added", () => {
    expect(errorOf(() => resistor("R1", "a", "b", 0)).code).toBe("invalid");
    expect(errorOf(() => resistor("R1", "a", "b", Number.NaN)).code).toBe("invalid");
    expect(errorOf(() => capacitor("C1", "a", "b", -1)).code).toBe("invalid");
    expect(errorOf(() => vsource("V1", "a", "b", Infinity)).code).toBe("invalid");
  });

  it("rejects duplicate ids and empty circuits", () => {
    const c = new Circuit();
    c.add(resistor("R1", "a", "0", 1));
    expect(errorOf(() => c.add(resistor("R1", "a", "0", 1))).code).toBe("invalid");
    expect(errorOf(() => solveDc(new Circuit())).code).toBe("invalid");
  });

  it("rejects a non-finite source value at solve time", () => {
    const c = new Circuit();
    c.add(vsource("V1", "a", "0", () => Number.NaN));
    c.add(resistor("R1", "a", "0", 1));
    expect(errorOf(() => solveDc(c)).code).toBe("invalid");
  });
});

describe("review fixes", () => {
  it("an ideal op-amp buffer fed through 10 MΩ is not singular and follows its input", () => {
    // No input current, so no drop across 10 MΩ: OUT = IN+ = 1 V.
    const c = new Circuit();
    c.add(vsource("VP", "vp", "0", 5));
    c.add(vsource("VN", "vn", "0", -5));
    c.add(vsource("VI", "src", "0", 1));
    c.add(resistor("RS", "src", "plus", 10e6));
    c.add(
      opamp("U1", { plus: "plus", minus: "out", out: "out", vPos: "vp", vNeg: "vn" }, OPAMPS.ideal),
    );
    c.add(resistor("RL", "out", "0", 10e3));
    const r = solveDc(c);
    expect(r.v("out")).toBeCloseTo(1, 3);
    expect(r.v("plus")).toBeCloseTo(1, 3);
  });

  it("a Solution keeps its numbers after the elements are solved again or a pin is changed", () => {
    // 5 V pin (25 Ω) into 975 Ω: 5 mA.
    const pin = mcuPin("D2", "a", { mode: "output", level: 1 });
    const r1 = resistor("R1", "a", "0", 975);
    const first = new Circuit();
    first.add(pin);
    first.add(r1);
    const s1 = solveDc(first);
    expect(s1.i("R1")).toBeCloseTo(0.005, 6);
    // The same elements in another circuit, in another order, with another node first.
    const second = new Circuit();
    second.add(vsource("VX", "b", "0", 1));
    second.add(resistor("RX", "b", "0", 1));
    second.add(r1);
    second.add(pin);
    solveDc(second);
    pin.setDrive({ mode: "output", level: 0 });
    expect(s1.i("R1")).toBeCloseTo(0.005, 6);
    expect(s1.i("D2")).toBeCloseTo(0.005, 6);
    expect(s1.v("a")).toBeCloseTo(4.875, 6);
  });
});
