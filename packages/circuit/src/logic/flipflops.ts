import type { Component, PinReader } from "./engine";
import { invert, known, type Logic } from "./values";

/**
 * What a clock input did since the last evaluation:
 * - "edge": a rising edge, 0 → 1.
 * - "maybe": 0 → unknown, a possible edge. The owner saves its state from before this.
 * - "resolve": that unknown level became 1. Exactly one edge happened, so the owner applies it to
 *   the state saved at "maybe". Unknown → 0 is no resolution: the merged state stays.
 * At power-up the clock has no known level, so its first level never counts as an edge.
 */
export type ClockEvent = "edge" | "maybe" | "resolve" | undefined;

export function risingEdge() {
  let last: 0 | 1 | undefined;
  let pending = false;
  return (clk: Logic): ClockEvent => {
    const k = known(clk);
    if (k === "x") {
      if (last !== 0 || pending) return undefined;
      pending = true;
      return "maybe";
    }
    const was = last;
    last = k;
    if (pending) {
      pending = false;
      return k === 1 ? "resolve" : undefined;
    }
    return was === 0 && k === 1 ? "edge" : undefined;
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
  // While the clock is unknown after 0: Q before the window, and every outcome an edge at any
  // moment of the window could give, merged (the data may change inside the window).
  let before: Logic = 0;
  let outcome: Logic = 0;
  let pending = false;
  const edge = risingEdge();
  return {
    inputs: [...data, "CLK"],
    outputs: ["Q", "QN"],
    evaluate(io) {
      const e = edge(io.level("CLK"));
      if (e === "edge") q = next(q, io);
      else if (e === "maybe") {
        before = q;
        outcome = next(before, io);
        pending = true;
        q = maybe(before, outcome);
      } else if (e === "resolve") {
        q = maybe(outcome, next(before, io));
        pending = false;
      } else if (pending && known(io.level("CLK")) !== "x") pending = false;
      else if (pending) {
        outcome = maybe(outcome, next(before, io));
        q = maybe(before, outcome);
      }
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

const jk = (q: Logic, j: 0 | 1, k: 0 | 1): Logic => (j && k ? invert(q) : j ? 1 : k ? 0 : q);

/**
 * JK flip-flop: J sets, K resets, both toggle, neither holds. An unknown J or K takes both values,
 * and Q is unknown only if the outcomes differ.
 */
export const jkFlipFlop = () =>
  flipFlop(["J", "K"], (q, io) => {
    const options = (v: Logic): (0 | 1)[] => {
      const k = known(v);
      return k === "x" ? [0, 1] : [k];
    };
    const outcomes = options(io.level("J")).flatMap((j) =>
      options(io.level("K")).map((k) => jk(q, j, k)),
    );
    return outcomes.reduce((a, b) => maybe(a, b));
  });
