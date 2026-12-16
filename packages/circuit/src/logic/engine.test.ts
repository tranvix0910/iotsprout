import { describe, expect, it } from "vitest";
import { GATE_DELAY_NS, LogicSim } from "./engine";
import { gate } from "./gates";

describe("LogicSim propagation", () => {
  it("a chain of four inverters delays an edge by 4 gate delays", () => {
    const sim = new LogicSim();
    const nets = ["n0", "n1", "n2", "n3", "n4"];
    for (let i = 0; i < 4; i++) sim.add(`inv${i}`, gate("not"), { A: nets[i]!, Y: nets[i + 1]! });
    sim.drive("n0", 0);
    expect(sim.settle().settled).toBe(true);
    expect(sim.level("n4")).toBe(0);
    const t = sim.now + 100;
    sim.drive("n0", 1, t);
    sim.run(t + 4 * GATE_DELAY_NS - 1);
    expect(sim.level("n4")).toBe(0);
    expect(sim.level("n3")).toBe(0); // three inversions of 1
    sim.run(t + 4 * GATE_DELAY_NS);
    expect(sim.level("n4")).toBe(1);
  });

  it("an unconnected gate input floats and gives an unknown output unless another input controls it", () => {
    const sim = new LogicSim();
    sim.add("g", gate("and", 2), { A: "a", B: "open", Y: "y" });
    sim.drive("a", 1);
    sim.settle();
    expect(sim.level("open")).toBe("z");
    expect(sim.level("y")).toBe("x");
    sim.drive("a", 0);
    sim.settle();
    expect(sim.level("y")).toBe(0);
  });

  it("two drivers that disagree give an unknown net; agreeing drivers do not", () => {
    const sim = new LogicSim();
    sim.add("g1", gate("not"), { A: "a", Y: "y" });
    sim.add("g2", gate("not"), { A: "b", Y: "y" });
    sim.drive("a", 0);
    sim.drive("b", 0);
    sim.settle();
    expect(sim.level("y")).toBe(1);
    sim.drive("b", 1);
    sim.settle();
    expect(sim.level("y")).toBe("x");
  });

  it("a pull resistor sets a net only while nothing drives it", () => {
    const sim = new LogicSim();
    sim.pull("p", 1);
    expect(sim.level("p")).toBe(1);
    sim.drive("p", 0);
    expect(sim.level("p")).toBe(0);
    sim.drive("p", "z");
    expect(sim.level("p")).toBe(1);
  });

  it("an analog voltage reads with the 74HC input thresholds", () => {
    const sim = new LogicSim({ vcc: 5 });
    sim.add("g", gate("not"), { A: "a", Y: "y" });
    sim.driveVolts("a", 2.5);
    sim.settle();
    expect(sim.level("y")).toBe("x");
    sim.driveVolts("a", 3.5);
    sim.settle();
    expect(sim.level("y")).toBe(0);
    sim.driveVolts("a", 1.5);
    sim.settle();
    expect(sim.level("y")).toBe(1);
  });

  it("rejects a zero delay and a drive in the past", () => {
    const sim = new LogicSim();
    expect(() => sim.add("g", gate("not"), { A: "a", Y: "y" }, 0)).toThrow();
    sim.run(50);
    expect(() => sim.drive("a", 1, 10)).toThrow();
  });
});

describe("feedback", () => {
  /** SR latch from two cross-coupled NAND gates: active-low S̄ and R̄. */
  function nandLatch() {
    const sim = new LogicSim();
    sim.add("g1", gate("nand", 2), { A: "sn", B: "qn", Y: "q" });
    sim.add("g2", gate("nand", 2), { A: "rn", B: "q", Y: "qn" });
    return sim;
  }

  it("a NAND SR latch sets, holds, resets and holds again", () => {
    const sim = nandLatch();
    sim.drive("sn", 1);
    sim.drive("rn", 1);
    expect(sim.settle().settled).toBe(true);
    expect(sim.level("q")).toBe("x"); // never set: unknown, as at power-up
    sim.drive("sn", 0);
    expect(sim.settle().settled).toBe(true);
    expect([sim.level("q"), sim.level("qn")]).toEqual([1, 0]);
    sim.drive("sn", 1);
    expect(sim.settle().settled).toBe(true);
    expect([sim.level("q"), sim.level("qn")]).toEqual([1, 0]);
    sim.drive("rn", 0);
    sim.settle();
    expect([sim.level("q"), sim.level("qn")]).toEqual([0, 1]);
    sim.drive("rn", 1);
    sim.settle();
    expect([sim.level("q"), sim.level("qn")]).toEqual([0, 1]);
    sim.drive("sn", 0);
    sim.drive("rn", 0);
    sim.settle();
    expect([sim.level("q"), sim.level("qn")]).toEqual([1, 1]); // the forbidden state
  });

  it("releasing both inputs of a NAND latch at once oscillates in the ideal model, and settle() gives up", () => {
    const sim = nandLatch();
    sim.drive("sn", 0);
    sim.drive("rn", 0);
    sim.settle();
    sim.drive("sn", 1);
    sim.drive("rn", 1);
    const r = sim.settle(2000);
    expect(r.settled).toBe(false);
  });

  it("a NOR SR latch sets, holds and resets", () => {
    const sim = new LogicSim();
    sim.add("g1", gate("nor", 2), { A: "r", B: "qn", Y: "q" });
    sim.add("g2", gate("nor", 2), { A: "s", B: "q", Y: "qn" });
    sim.drive("s", 1);
    sim.drive("r", 0);
    expect(sim.settle().settled).toBe(true);
    expect([sim.level("q"), sim.level("qn")]).toEqual([1, 0]);
    sim.drive("s", 0);
    sim.settle();
    expect(sim.level("q")).toBe(1);
    sim.drive("r", 1);
    sim.settle();
    expect([sim.level("q"), sim.level("qn")]).toEqual([0, 1]);
    sim.drive("r", 0);
    sim.settle();
    expect(sim.level("q")).toBe(0);
  });

  /** NAND(EN, n3) → n1 → NOT → n2 → NOT → n3: three inversions in the loop while EN is high. */
  function ring(maxEvents?: number) {
    const sim = new LogicSim(maxEvents ? { maxEvents } : {});
    sim.add("g1", gate("nand", 2), { A: "en", B: "n3", Y: "n1" });
    sim.add("g2", gate("not"), { A: "n1", Y: "n2" });
    sim.add("g3", gate("not"), { A: "n2", Y: "n3" });
    return sim;
  }

  it("a gated ring oscillator rests while disabled and toggles every 3 gate delays when enabled", () => {
    const sim = ring();
    sim.drive("en", 0);
    expect(sim.settle().settled).toBe(true);
    expect([sim.level("n1"), sim.level("n2"), sim.level("n3")]).toEqual([1, 0, 1]);
    const edges: number[] = [];
    sim.watch((net, _level, t) => net === "n1" && edges.push(t));
    const t0 = sim.now;
    sim.drive("en", 1, t0);
    sim.run(t0 + 600);
    // Half period = 3 × 10 ns; first edge one delay after EN rises.
    expect(edges.length).toBe(20);
    expect(edges[0]).toBe(t0 + GATE_DELAY_NS);
    for (let i = 1; i < edges.length; i++)
      expect(edges[i]! - edges[i - 1]!).toBe(3 * GATE_DELAY_NS);
  });

  it("an enabled ring oscillator never settles and run() stops at its event budget", () => {
    const sim = ring(5000);
    sim.drive("en", 0);
    sim.settle();
    sim.drive("en", 1);
    expect(sim.settle(5000).settled).toBe(false);
    const r = sim.run(1e12);
    expect(r.budgetHit).toBe(true);
    expect(sim.now).toBeLessThan(1e12);
  });
});

describe("external drivers", () => {
  it("two outside sources that disagree on one net give unknown, keyed by source id", () => {
    const sim = new LogicSim();
    sim.drive("n", 1, sim.now, "uno:D2");
    sim.drive("n", 1, sim.now, "btn1");
    expect(sim.level("n")).toBe(1);
    sim.drive("n", 0, sim.now, "btn1");
    expect(sim.level("n")).toBe("x");
    sim.drive("n", "z", sim.now, "btn1");
    expect(sim.level("n")).toBe(1);
  });

  it("an analog source and a digital source on one net give unknown", () => {
    const sim = new LogicSim({ vcc: 4.5 });
    sim.driveVolts("n", 2.0, sim.now, "pot");
    expect(sim.level("n")).toBe("x");
    sim.drive("n", 0, sim.now, "uno:D3");
    expect(sim.level("n")).toBe("x");
  });
});
