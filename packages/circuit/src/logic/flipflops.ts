import type { Component, PinReader } from "./engine";
import { invert, known, type Logic } from "./values";

/**
 * Watches one clock input for rising edges. A rising edge is the clock reaching 1 after it was
 * last known to be 0; reaching an unknown level after 0 is a possible edge. At power-up the clock
 * has no known level yet, so its first level never counts as an edge.
 */
export function risingEdge() {
  let last: 0 | 1 | undefined;
  return (clk: Logic): "edge" | "maybe" | undefined => {
    const k = known(clk);
    const was = last;
    if (k !== "x") last = k;
    if (was !== 0) return undefined;
    return k === 1 ? "edge" : k === "x" ? "maybe" : undefined;
  };
}

/** After a possible edge, a bit keeps its value only if the edge would not have changed it. */
export const maybe = (now: Logic, next: Logic): Logic => (now === next ? now : "x");

/**
 * Positive-edge-triggered flip-flop with outputs Q and QN. Q powers up as 0: real parts start in
 * an undefined state, but a learner's counter should start counting without a reset input.
 */
function flipFlop(data: string[], next: (q: Logic, io: PinReader) => Logic): Component {
  let q: Logic = 0;
  const edge = risingEdge();
  return {
    inputs: [...data, "CLK"],
    outputs: ["Q", "QN"],
    evaluate(io) {
      const e = edge(io.level("CLK"));
      if (e === "edge") q = next(q, io);
      else if (e === "maybe") q = maybe(q, next(q, io));
      return { Q: q, QN: invert(q) };
    },
  };
}

/** D flip-flop: Q takes D on each rising edge of CLK. */
export const dFlipFlop = () => flipFlop(["D"], (_q, io) => known(io.level("D")));

/** T flip-flop: Q toggles on a rising edge while T is 1, holds while T is 0. */
export const tFlipFlop = () =>
  flipFlop(["T"], (q, io) => {
    const t = known(io.level("T"));
    return t === 1 ? invert(q) : t === 0 ? q : maybe(q, invert(q));
  });

/** JK flip-flop: J sets, K resets, both toggle, neither holds. */
export const jkFlipFlop = () =>
  flipFlop(["J", "K"], (q, io) => {
    const j = known(io.level("J"));
    const k = known(io.level("K"));
    if (j === "x" || k === "x") return "x";
    if (j && k) return invert(q);
    return j ? 1 : k ? 0 : q;
  });
