import type { Component, PinReader } from "./engine";
import { risingEdge, maybe } from "./flipflops";
import { evalGate, type GateKind } from "./gates";
import { known, schmittLevel, type Logic } from "./values";

export type IcName =
  "74HC00" | "74HC02" | "74HC04" | "74HC08" | "74HC14" | "74HC32" | "74HC86" | "74HC595";

export interface IcDef {
  label: string;
  /** Pin names in DIP pin-number order (index 0 is pin 1), from the TI SN74HC datasheets. */
  pins: readonly string[];
  outputs: readonly string[];
  make(): Component;
}

/** A chip drives its outputs only with VCC at 1 and GND at 0; otherwise they float. */
const powered = (io: PinReader) => io.level("VCC") === 1 && io.level("GND") === 0;
const floating = (outputs: readonly string[]) =>
  Object.fromEntries(outputs.map((o) => [o, "z" as Logic]));

function chip(
  label: string,
  pins: string,
  outputs: string[],
  logic: (io: PinReader) => Record<string, Logic>,
): IcDef {
  const all = pins.split(" ");
  return {
    label,
    pins: all,
    outputs,
    make: () => ({
      inputs: all.filter((p) => !outputs.includes(p)),
      outputs,
      evaluate: (io) => (powered(io) ? logic(io) : floating(outputs)),
    }),
  };
}

const QUAD = "1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC";
const HEX = "1A 1Y 2A 2Y 3A 3Y GND 4Y 4A 5Y 5A 6Y 6A VCC";
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

function quad(label: string, kind: GateKind, pins = QUAD): IcDef {
  return chip(
    label,
    pins,
    range(4).map((g) => `${g}Y`),
    (io) =>
      Object.fromEntries(
        range(4).map((g) => [`${g}Y`, evalGate(kind, [io.level(`${g}A`), io.level(`${g}B`)])]),
      ),
  );
}

/** Six Schmitt-trigger inverters; each input remembers its level inside the hysteresis band. */
function hc14(): IcDef {
  const def = chip(
    "Hex Schmitt-trigger inverter",
    HEX,
    range(6).map((g) => `${g}Y`),
    () => ({}),
  );
  return {
    ...def,
    make() {
      const seen: Logic[] = range(6).map(() => "x");
      const inner = def.make();
      return {
        ...inner,
        evaluate(io) {
          if (!powered(io)) return floating(def.outputs);
          const out: Record<string, Logic> = {};
          for (const g of range(6)) {
            const v = io.volts(`${g}A`);
            seen[g - 1] = v === undefined ? "x" : schmittLevel(v, io.vcc, seen[g - 1]!);
            out[`${g}Y`] = evalGate("not", [seen[g - 1]!]);
          }
          return out;
        },
      };
    },
  };
}

const Q8 = ["QA", "QB", "QC", "QD", "QE", "QF", "QG", "QH"];

/**
 * 8-bit shift register with output latches (SN74HC595 function table). SRCLK rising shifts SER
 * into QA's stage; RCLK rising copies the shift register into the storage register; SRCLR low
 * clears the shift register at once; OE high floats QA–QH. QH' is the last shift stage and is
 * always driven. With both clocks rising together, storage gets the data from before the shift.
 * Both registers power up as 0.
 */
function hc595(): IcDef {
  const pins = "QB QC QD QE QF QG QH GND QH' SRCLR SRCLK RCLK OE SER QA VCC";
  const outputs = [...Q8, "QH'"];
  const base = chip("8-bit shift register", pins, outputs, () => ({}));
  return {
    ...base,
    make() {
      let sr: Logic[] = Q8.map(() => 0);
      let st: Logic[] = Q8.map(() => 0);
      // While SRCLK is unknown after 0: the register before the window, and the merged
      // results of an edge at any moment of it (SER or SRCLR may change inside the window).
      let srBefore = sr;
      let shifted = sr;
      let pending = false;
      const shiftEdge = risingEdge();
      const latchEdge = risingEdge();
      return {
        ...base.make(),
        evaluate(io) {
          if (!powered(io)) return floating(outputs);
          const r = latchEdge(io.level("RCLK"));
          const s = shiftEdge(io.level("SRCLK"));
          const merge = (a: Logic[], b: Logic[]) => a.map((v, i) => maybe(v, b[i]!));
          // Storage takes the shift register from before any shift in this evaluation.
          if (r === "edge" || r === "resolve") st = [...sr];
          else if (r === "maybe") st = merge(st, sr);
          const ser = known(io.level("SER"));
          const shift = (reg: Logic[]) => [ser, ...reg.slice(0, 7)];
          const clockX = known(io.level("SRCLK")) === "x";
          if (s === "maybe") {
            srBefore = sr;
            shifted = shift(sr);
          } else if (pending && clockX && !s) shifted = merge(shifted, shift(srBefore));
          if (s === "maybe") pending = true;
          else if (!clockX) pending = false;
          const clocked =
            s === "edge"
              ? shift(sr)
              : s === "resolve"
                ? merge(shifted, shift(srBefore))
                : pending
                  ? merge(srBefore, shifted)
                  : sr;
          const clr = known(io.level("SRCLR"));
          const zeros = Q8.map((): Logic => 0);
          sr = clr === 1 ? clocked : clr === 0 ? zeros : merge(clocked, zeros);
          // A clear inside the window wins over any edge before it: the edge that resolves the
          // window shifts the register as it is after the clear.
          if (pending && clr !== 1) {
            srBefore = sr;
            shifted = shift(sr);
          }
          const oe = known(io.level("OE"));
          const out: Record<string, Logic> = { "QH'": sr[7]! };
          Q8.forEach((q, i) => (out[q] = oe === 0 ? st[i]! : oe === 1 ? "z" : "x"));
          return out;
        },
      };
    },
  };
}

export const ICS: Record<IcName, IcDef> = {
  "74HC00": quad("Quad 2-input NAND", "nand"),
  "74HC02": quad("Quad 2-input NOR", "nor", "1Y 1A 1B 2Y 2A 2B GND 3A 3B 3Y 4A 4B 4Y VCC"),
  "74HC04": chip(
    "Hex inverter",
    HEX,
    range(6).map((g) => `${g}Y`),
    (io) =>
      Object.fromEntries(range(6).map((g) => [`${g}Y`, evalGate("not", [io.level(`${g}A`)])])),
  ),
  "74HC08": quad("Quad 2-input AND", "and"),
  "74HC14": hc14(),
  "74HC32": quad("Quad 2-input OR", "or"),
  "74HC86": quad("Quad 2-input XOR", "xor"),
  "74HC595": hc595(),
};
