import { BREADBOARD_FULL, BREADBOARD_MINI, PITCH, type BreadboardDef } from "../breadboard";
import type { PartDef, PartGroup, PinDef } from "../parts/types";
import type { Component } from "./engine";
import { dFlipFlop, jkFlipFlop, tFlipFlop } from "./flipflops";
import { gate, gateInputs, type GateKind } from "./gates";
import { ICS } from "./ics";

/**
 * A part for the logic engine or the breadboard. Same shape as PartDef, plus the two palette
 * groups the catalog does not have yet, the component the logic engine runs, and the strips a
 * breadboard joins internally. Registering these in PARTS waits for the catalog rewrite.
 */
export type LogicPartDef = Omit<PartDef, "group"> & {
  group: PartGroup | "logic" | "wiring";
  logic?: () => Component;
  strips?: string[][];
};

const pin = (name: string, x: number, y: number, kind: PinDef["kind"] = "digital"): PinDef => ({
  name,
  kind,
  x,
  y,
});

function gatePart(kind: GateKind, n: number): LogicPartDef {
  const ins = gateInputs(n);
  // Width and height differ by a multiple of 2 pitches, so every pin stays on the grid when the
  // part is turned 90° about its centre. Four inputs skip the middle row, where Y sits.
  const height = n === 4 ? 60 : 40;
  const ys = n === 1 ? [20] : n === 2 ? [10, 30] : n === 3 ? [10, 20, 30] : [10, 20, 40, 50];
  const sized = kind === "not" || kind === "xor" || kind === "xnor";
  const type = sized ? `logic-${kind}` : `logic-${kind}-${n}`;
  return {
    type,
    element: `iotsprout-${type}`,
    label: sized ? `${kind.toUpperCase()} gate` : `${n}-input ${kind.toUpperCase()} gate`,
    group: "logic",
    width: 60,
    height,
    pins: [...ins.map((p, i) => pin(p, 0, ys[i]!)), pin("Y", 60, height / 2)],
    behaviors: [],
    logic: () => gate(kind, n),
  };
}

function flipFlopPart(kind: "d" | "t" | "jk", make: () => Component): LogicPartDef {
  const type = `logic-${kind}-flipflop`;
  const pins =
    kind === "jk"
      ? [pin("J", 0, 10), pin("CLK", 0, 30), pin("K", 0, 50), pin("Q", 60, 10), pin("QN", 60, 50)]
      : [pin(kind.toUpperCase(), 0, 20), pin("CLK", 0, 40), pin("Q", 60, 20), pin("QN", 60, 40)];
  return {
    type,
    element: `iotsprout-${type}`,
    label: `${kind.toUpperCase()} flip-flop`,
    group: "logic",
    width: 60,
    height: 60,
    pins,
    behaviors: [],
    logic: make,
  };
}

/** DIP chip seen from above, notch on the left: pins 1..n/2 along the bottom, left to right. */
function icPart(name: keyof typeof ICS): LogicPartDef {
  const ic = ICS[name];
  const n = ic.pins.length;
  const type = name.toLowerCase();
  const width = (n / 2 + 1) * PITCH;
  return {
    type,
    element: `iotsprout-${type}`,
    label: `${name} ${ic.label}`,
    group: "logic",
    width,
    // Rows stay 3 pitches apart. A 14-pin chip (7 pitches wide plus margins) gets one extra pitch
    // of height so width − height is even in pitches and rotated legs land on holes.
    height: ((width / PITCH - 3) % 2 === 0 ? 3 : 4) * PITCH,
    pins: ic.pins.map((p, i) => {
      const kind = p === "VCC" ? "power" : p === "GND" ? "ground" : "digital";
      return i < n / 2
        ? pin(p, (i + 1) * PITCH, 3 * PITCH, kind)
        : pin(p, (n - i) * PITCH, 0, kind);
    }),
    behaviors: [],
    logic: ic.make,
  };
}

function breadboardPart(def: BreadboardDef, label: string): LogicPartDef {
  return {
    type: def.type,
    element: `iotsprout-${def.type}`,
    label,
    group: "wiring",
    width: def.width,
    height: def.height,
    pins: def.holes.map((h) => pin(h.name, h.x, h.y, "passive")),
    behaviors: [],
    strips: def.strips,
  };
}

/** A dot where several wires meet. Every wire ending on it joins the same net. */
const junction: LogicPartDef = {
  type: "wire-junction",
  element: "iotsprout-wire-junction",
  label: "Wire junction",
  group: "wiring",
  width: 20,
  height: 20,
  pins: [pin("J", 10, 10, "passive")],
  behaviors: [],
};

export const LOGIC_PARTS: LogicPartDef[] = [
  gatePart("not", 1),
  gatePart("xor", 2),
  gatePart("xnor", 2),
  ...(["and", "or", "nand", "nor"] as const).flatMap((k) => [2, 3, 4].map((n) => gatePart(k, n))),
  flipFlopPart("d", dFlipFlop),
  flipFlopPart("t", tFlipFlop),
  flipFlopPart("jk", jkFlipFlop),
  ...(Object.keys(ICS) as (keyof typeof ICS)[]).map(icPart),
  breadboardPart(BREADBOARD_FULL, "Breadboard (full size)"),
  breadboardPart(BREADBOARD_MINI, "Breadboard (mini)"),
  junction,
];

const byType = new Map(LOGIC_PARTS.map((p) => [p.type, p]));
export const logicPart = (type: string): LogicPartDef | undefined => byType.get(type);
