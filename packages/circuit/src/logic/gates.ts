import type { Component } from "./engine";
import { invert, known, type Logic } from "./values";

export type GateKind = "not" | "and" | "or" | "nand" | "nor" | "xor" | "xnor";

const ARITY: Record<GateKind, [number, number]> = {
  not: [1, 1],
  xor: [2, 2],
  xnor: [2, 2],
  and: [2, 4],
  or: [2, 4],
  nand: [2, 4],
  nor: [2, 4],
};

/** Output of a gate. A controlling input (0 for AND, 1 for OR) wins over unknown inputs. */
export function evalGate(kind: GateKind, inputs: readonly Logic[]): Logic {
  const [min, max] = ARITY[kind];
  if (inputs.length < min || inputs.length > max)
    throw new Error(`${kind} takes ${min}–${max} inputs, got ${inputs.length}`);
  const ins = inputs.map(known);
  switch (kind) {
    case "not":
      return invert(ins[0]!);
    case "and":
      return ins.includes(0) ? 0 : ins.includes("x") ? "x" : 1;
    case "or":
      return ins.includes(1) ? 1 : ins.includes("x") ? "x" : 0;
    case "nand":
      return invert(evalGate("and", ins));
    case "nor":
      return invert(evalGate("or", ins));
    case "xor":
      return ins.includes("x") ? "x" : ((ins.filter((v) => v === 1).length % 2) as 0 | 1);
    case "xnor":
      return invert(evalGate("xor", ins));
  }
}

/** Input pin names of an n-input gate: A, B, C, D. */
export const gateInputs = (n: number) => ["A", "B", "C", "D"].slice(0, n);

/** A gate as a simulator component: inputs A–D, output Y. NOT has input A only. */
export function gate(kind: GateKind, n = kind === "not" ? 1 : 2): Component {
  const inputs = gateInputs(n);
  evalGate(
    kind,
    inputs.map(() => 0),
  ); // validates n
  return {
    inputs,
    outputs: ["Y"],
    evaluate: (io) => ({
      Y: evalGate(
        kind,
        inputs.map((p) => io.level(p)),
      ),
    }),
  };
}
