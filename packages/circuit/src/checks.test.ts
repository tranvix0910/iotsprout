import { describe, expect, it } from "vitest";
import { checkCircuit } from "./checks";
import { blinkCircuit, circuit } from "./testing";

const codes = (...args: Parameters<typeof checkCircuit>) =>
  checkCircuit(...args).map((w) => w.code);

describe("circuit checks", () => {
  it("is quiet for a correct Blink circuit", () => {
    expect(checkCircuit(blinkCircuit(), { outputs: { D13: true } })).toEqual([]);
  });

  it("warns about an LED with no resistor", () => {
    const p = circuit([{ id: "led1", type: "led" }], ["uno:13 led1:A", "led1:C uno:GND.1"]);
    const [w] = checkCircuit(p, { outputs: { D13: true } });
    expect(w).toMatchObject({ code: "led-no-resistor", parts: ["led1"] });
    expect(w?.message).toMatch(/220/);
  });

  it("warns about an LED with no resistor even before the sketch runs", () => {
    const p = circuit([{ id: "led1", type: "led" }], ["uno:5V led1:A", "led1:C uno:GND.1"]);
    expect(codes(p)).toContain("led-no-resistor");
  });

  it("warns about a HIGH pin shorted to GND", () => {
    const p = circuit([], ["uno:7 uno:GND.1"]);
    expect(codes(p, { outputs: {} })).toEqual([]);
    const [w] = checkCircuit(p, { outputs: { D7: true } });
    expect(w?.code).toBe("short-circuit");
    expect(w?.message).toMatch(/pin 7/);
  });

  it("warns about 5V shorted to GND through a pressed button", () => {
    const p = circuit(
      [{ id: "btn", type: "pushbutton", props: { pressed: true } }],
      ["uno:5V btn:1.l", "btn:2.l uno:GND.1"],
    );
    expect(codes(p)).toContain("short-circuit");
  });

  it("warns about a part with no ground", () => {
    const p = circuit(
      [
        { id: "r1", type: "resistor" },
        { id: "led1", type: "led" },
      ],
      ["uno:13 r1:1", "r1:2 led1:A"],
    );
    expect(checkCircuit(p)).toEqual([
      expect.objectContaining({ code: "no-ground", parts: ["led1"] }),
    ]);
  });

  it("finds ground through a resistor and through any GND pin", () => {
    const p = circuit(
      [
        { id: "r1", type: "resistor" },
        { id: "led1", type: "led" },
      ],
      ["uno:13 led1:A", "led1:C r1:1", "r1:2 uno:GND.3"],
    );
    expect(codes(p)).not.toContain("no-ground");
  });

  it("says nothing about parts that are not wired yet", () => {
    expect(checkCircuit(circuit([{ id: "pot", type: "potentiometer" }], []))).toEqual([]);
  });
});

describe("analog errors in the circuit check", () => {
  it("lists a part the analog solver cannot use, naming it", () => {
    const p = circuit(
      [
        { id: "r1", type: "resistor", props: { resistance: 1000 } },
        { id: "c1", type: "capacitor-ceramic", props: { capacitance: 0 } },
      ],
      ["uno:5V r1:1", "r1:2 c1:1", "c1:2 uno:GND.1"],
    );
    const w = checkCircuit(p).find((x) => x.code === "analog-error");
    expect(w?.parts).toEqual(["c1"]);
    expect(w?.message).toMatch(/c1.*capacitance/);
  });

  it("uses a running circuit's analog error when the board carries one", () => {
    const board = {
      outputs: {},
      analog: { parts: {}, inputs: {}, analog: {}, error: "did not converge" },
    };
    expect(checkCircuit(blinkCircuit(), board).map((w) => w.message)).toContain(
      "The analog circuit could not be solved: did not converge",
    );
  });

  it("is quiet for a circuit the analog solver handles", () => {
    const p = circuit([{ id: "c1", type: "capacitor-ceramic" }], ["uno:5V c1:1", "c1:2 uno:GND.1"]);
    expect(codes(p)).not.toContain("analog-error");
  });
});
