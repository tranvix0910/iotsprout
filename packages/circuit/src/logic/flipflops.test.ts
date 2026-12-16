import { describe, expect, it } from "vitest";
import { LogicSim } from "./engine";
import { dFlipFlop, jkFlipFlop, tFlipFlop } from "./flipflops";
import type { Logic } from "./values";

type Kind = "d" | "t" | "jk";
const make = { d: dFlipFlop, t: tFlipFlop, jk: jkFlipFlop };
const dataPins = { d: ["D"], t: ["T"], jk: ["J", "K"] };

function ff(kind: Kind) {
  const sim = new LogicSim();
  const pins: Record<string, string> = { CLK: "clk", Q: "q", QN: "qn" };
  for (const p of dataPins[kind]) pins[p] = p.toLowerCase();
  sim.add("ff", make[kind](), pins);
  sim.drive("clk", 0);
  for (const p of dataPins[kind]) sim.drive(p.toLowerCase(), 0);
  sim.settle();
  return sim;
}

const edge = (sim: LogicSim) => {
  sim.drive("clk", 1);
  sim.settle();
  sim.drive("clk", 0);
  sim.settle();
};

/** Force Q to a known value through the data inputs (each kind has a way to load 0 or 1). */
function load(sim: LogicSim, kind: Kind, q: 0 | 1) {
  if (kind === "d") sim.drive("d", q);
  if (kind === "jk") {
    sim.drive("j", q);
    sim.drive("k", (1 - q) as 0 | 1);
  }
  if (kind === "t") sim.drive("t", sim.level("q") === q ? 0 : 1);
  sim.settle();
  edge(sim);
  expect(sim.level("q")).toBe(q);
}

describe("flip-flops: next state on a rising clock edge, every case", () => {
  it("powers up with Q = 0 and QN = 1", () => {
    for (const kind of ["d", "t", "jk"] as const) {
      const sim = ff(kind);
      expect([sim.level("q"), sim.level("qn")]).toEqual([0, 1]);
    }
  });

  // Characteristic tables (Q is the state before the edge).
  const table: [Kind, (q: number, ins: number[]) => number, number][] = [
    ["d", (_q, [d]) => d!, 1],
    ["t", (q, [t]) => (t ? 1 - q : q), 1],
    ["jk", (q, [j, k]) => (j && k ? 1 - q : j ? 1 : k ? 0 : q), 2],
  ];
  for (const [kind, next, n] of table)
    it(`${kind.toUpperCase()} flip-flop`, () => {
      for (const q of [0, 1] as const)
        for (let v = 0; v < 1 << n; v++) {
          const sim = ff(kind);
          load(sim, kind, q);
          const ins = Array.from({ length: n }, (_, i) => (v >> i) & 1);
          dataPins[kind].forEach((p, i) => sim.drive(p.toLowerCase(), ins[i] as 0 | 1));
          sim.settle();
          expect(sim.level("q")).toBe(q); // data alone never changes Q
          sim.drive("clk", 1);
          sim.settle();
          const want = next(q, ins);
          expect([sim.level("q"), sim.level("qn")]).toEqual([want, 1 - want]);
          sim.drive("clk", 0); // falling edge: no change
          sim.settle();
          expect(sim.level("q")).toBe(want);
        }
    });
});

describe("flip-flops with unknown inputs", () => {
  it("an unknown D sampled on an edge makes Q unknown", () => {
    const sim = ff("d");
    sim.drive("d", "z");
    sim.settle();
    edge(sim);
    expect([sim.level("q"), sim.level("qn")]).toEqual(["x", "x"]);
  });

  it("an unknown clock makes Q unknown only if an edge would have changed it", () => {
    const sim = ff("d");
    sim.drive("d", 0);
    sim.drive("clk", "x" as Logic);
    sim.settle();
    expect(sim.level("q")).toBe(0);
    sim.drive("clk", 0);
    sim.drive("d", 1);
    sim.settle();
    sim.drive("clk", "x");
    sim.settle();
    expect(sim.level("q")).toBe("x");
  });
});

describe("a ripple counter from two T flip-flops", () => {
  it("counts 1, 2, 3, 0 on successive clock edges", () => {
    const sim = new LogicSim();
    sim.add("ff1", tFlipFlop(), { T: "one", CLK: "clk", Q: "q0", QN: "q0n" });
    sim.add("ff2", tFlipFlop(), { T: "one", CLK: "q0n", Q: "q1", QN: "q1n" });
    sim.drive("one", 1);
    sim.drive("clk", 0);
    sim.settle();
    const count = () => Number(sim.level("q0")) + 2 * Number(sim.level("q1"));
    expect(count()).toBe(0);
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      edge(sim);
      seen.push(count());
    }
    expect(seen).toEqual([1, 2, 3, 0]);
  });
});
