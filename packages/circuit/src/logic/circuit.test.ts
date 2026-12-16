import { describe, expect, it } from "vitest";
import { buildNetlist, pinKey } from "../netlist";
import { pluggedPins } from "../plugged";
import { resolve } from "../resolve";
import type { Project } from "../schema";
import { circuit } from "../testing";
import { LogicCircuit } from "./circuit";

const at = (p: Project, id: string, x: number, y: number, rotation: 0 | 90 | 180 | 270 = 0) => ({
  ...p,
  parts: p.parts.map((part) => (part.id === id ? { ...part, x, y, rotation } : part)),
});

describe("logic parts in a circuit", () => {
  it("an AND gate between two board outputs lights an LED through a resistor", () => {
    const p = circuit(
      [
        { id: "g1", type: "logic-and-2" },
        { id: "r1", type: "resistor" },
        { id: "led1", type: "led" },
      ],
      ["uno:2 g1:A", "uno:3 g1:B", "g1:Y r1:1", "r1:2 led1:A", "led1:C uno:GND.1"],
    );
    const logic = new LogicCircuit(p);
    expect(logic.active).toBe(true);
    logic.modes({ outputs: ["D2", "D3"] }, 0);
    const lit = (ms: number) => {
      const board = { outputs: {}, driven: logic.outputs(ms) };
      return resolve(p, board).parts.led1?.lit;
    };
    logic.pin("D2", true, 1);
    expect(lit(1)).toBe(false);
    logic.pin("D3", true, 2);
    expect(lit(2)).toBe(true);
    logic.pin("D2", false, 3);
    expect(lit(3)).toBe(false);
  });

  it("a board input reads a gate output; an input with nothing driving it floats", () => {
    const p = circuit([{ id: "n1", type: "logic-not" }], ["uno:4 n1:A", "n1:Y uno:5"]);
    const logic = new LogicCircuit(p);
    expect(resolve(p, { outputs: {}, driven: logic.outputs() }).inputs.D5).toBeUndefined();
    logic.modes({ outputs: ["D4"] }, 0);
    logic.pin("D4", false, 1);
    expect(resolve(p, { outputs: { D4: false }, driven: logic.outputs(1) }).inputs.D5).toBe(true);
    logic.pin("D4", true, 2);
    expect(resolve(p, { outputs: { D4: true }, driven: logic.outputs(2) }).inputs.D5).toBe(false);
  });

  it("a 74HC04 plugged into a breadboard runs from the rails' wiring", () => {
    // Full breadboard at (0, 0): column c is x = 10 + 10c; row e is y = 80, row f y = 110.
    // The chip at (100, 80) puts pin 14 (VCC) in e10 and pin 1 (1A) in f10, across the channel.
    let p = circuit(
      [
        { id: "bb", type: "breadboard-full" },
        { id: "u1", type: "74hc04" },
      ],
      ["uno:5V bb:a10", "uno:GND.1 bb:j16", "uno:2 bb:j10", "bb:j11 uno:3"],
    );
    p = at(at(p, "bb", 0, 0), "u1", 100, 80);
    const legs = new Map(pluggedPins(p));
    expect(legs.get("u1:VCC")).toBe("bb:e10");
    expect(legs.get("u1:1A")).toBe("bb:f10");
    expect(legs.get("u1:GND")).toBe("bb:f16");
    const net = buildNetlist(p);
    const same = (a: string, b: string) => net.netOf.get(a) === net.netOf.get(b);
    expect(same(pinKey({ part: "u1", pin: "1A" }), "uno:2")).toBe(true);
    expect(same("bb:e10", "bb:f10")).toBe(false); // the channel splits the column

    const logic = new LogicCircuit(p);
    logic.modes({ outputs: ["D2"] }, 0);
    logic.pin("D2", true, 1);
    expect(resolve(p, { outputs: { D2: true }, driven: logic.outputs(1) }).inputs.D3).toBe(false);
    logic.pin("D2", false, 2);
    expect(resolve(p, { outputs: { D2: false }, driven: logic.outputs(2) }).inputs.D3).toBe(true);
  });

  it("an unpowered chip drives nothing", () => {
    const p = circuit([{ id: "u1", type: "74hc04" }], ["uno:2 u1:1A", "u1:1Y uno:3"]);
    const logic = new LogicCircuit(p);
    logic.modes({ outputs: ["D2"] }, 0);
    logic.pin("D2", true, 1);
    expect(logic.outputs(1)).toEqual({});
  });

  it("a leg between holes does not plug in", () => {
    let p = circuit(
      [
        { id: "bb", type: "breadboard-mini" },
        { id: "u1", type: "74hc04" },
      ],
      [],
    );
    p = at(at(p, "bb", 0, 0), "u1", 104, 80);
    expect(pluggedPins(p)).toEqual([]);
    expect(new LogicCircuit(circuit([], [])).active).toBe(false);
  });
});
