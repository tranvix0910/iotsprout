import { readFileSync } from "node:fs";
import { parseCheckpoints } from "@iotsprout/circuit";
import { circuit } from "@iotsprout/circuit/testing";
import { describe, expect, it } from "vitest";
import { grade } from "./grade";

// blink.hex: D13 HIGH for 500 ms, then LOW for 500 ms, repeating.
const blink = readFileSync(new URL("../test/fixtures/blink.hex", import.meta.url), "utf8");
const reasons = (r: ReturnType<typeof grade>) =>
  r.results.filter((x) => !x.passed).map((x) => x.reason);
const ledAt = (ms: number, lit: boolean) => ({ type: "partState", part: "led1", lit, afterMs: ms });

// The grader must see the circuit the playground shows: logic parts, relay contacts, capacitors.
describe("grade: circuits beyond wires and resistors", () => {
  it("a NOT gate between D13 and the LED inverts the blink", () => {
    const p = circuit(
      [
        { id: "n1", type: "logic-not" },
        { id: "r1", type: "resistor", props: { resistance: 220 } },
        { id: "led1", type: "led" },
      ],
      ["uno:13 n1:A", "n1:Y r1:1", "r1:2 led1:A", "led1:C uno:GND.1"],
    );
    const cp = parseCheckpoints({ runMs: 1000, rules: [ledAt(250, false), ledAt(750, true)] });
    expect(reasons(grade(p, blink, cp))).toEqual([]);
  });

  it("a relay on D13 switches an LED powered from 5V through its contacts", () => {
    const p = circuit(
      [
        { id: "k1", type: "relay" },
        { id: "r1", type: "resistor", props: { resistance: 220 } },
        { id: "led1", type: "led" },
      ],
      [
        "uno:13 k1:COIL1",
        "k1:COIL2 uno:GND.1",
        "uno:5V k1:P1",
        "k1:NO1 r1:1",
        "r1:2 led1:A",
        "led1:C uno:GND.2",
      ],
    );
    const cp = parseCheckpoints({ runMs: 1000, rules: [ledAt(250, true), ledAt(750, false)] });
    expect(reasons(grade(p, blink, cp))).toEqual([]);
  });

  it("a capacitor charges over simulated time instead of jumping to its DC level", () => {
    // D13 → 1 kΩ → node, 1000 µF from node to GND, LED from node to GND: τ = 1 s. 250 ms after
    // D13 goes HIGH the node is near 5·(1 − e^−0.25) = 1.1 V, below the LED's forward voltage.
    // At DC the capacitor is open and the LED would be lit.
    const p = circuit(
      [
        { id: "r1", type: "resistor", props: { resistance: 1000 } },
        { id: "c1", type: "capacitor-electrolytic", props: { capacitance: 1000e-6 } },
        { id: "led1", type: "led" },
      ],
      ["uno:13 r1:1", "r1:2 c1:+", "c1:- uno:GND.1", "r1:2 led1:A", "led1:C uno:GND.2"],
    );
    const cp = parseCheckpoints({ runMs: 300, rules: [ledAt(250, false)] });
    expect(reasons(grade(p, blink, cp))).toEqual([]);
  });
});
