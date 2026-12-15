import { describe, expect, it } from "vitest";
import { resolve } from "./resolve";
import { blinkCircuit, circuit } from "./testing";

describe("LEDs", () => {
  it("light only while the anode side is driven HIGH", () => {
    const p = blinkCircuit();
    expect(resolve(p, { outputs: { D13: true } }).parts.led1?.lit).toBe(true);
    expect(resolve(p, { outputs: { D13: false } }).parts.led1?.lit).toBe(false);
    expect(resolve(p, { outputs: {} }).parts.led1?.lit).toBe(false);
  });

  it("stay off when the cathode has no path to ground", () => {
    const p = circuit(
      [
        { id: "r1", type: "resistor" },
        { id: "led1", type: "led" },
      ],
      ["uno:13 r1:1", "r1:2 led1:A"],
    );
    expect(resolve(p, { outputs: { D13: true } }).parts.led1?.lit).toBe(false);
  });

  it("stay off when wired backwards", () => {
    const p = circuit(
      [
        { id: "r1", type: "resistor" },
        { id: "led1", type: "led" },
      ],
      ["uno:13 r1:1", "r1:2 led1:C", "led1:A uno:GND.1"],
    );
    expect(resolve(p, { outputs: { D13: true } }).parts.led1?.lit).toBe(false);
  });

  it("light from 5V with the resistor on the cathode side", () => {
    const p = circuit(
      [
        { id: "r1", type: "resistor" },
        { id: "led1", type: "led" },
      ],
      ["uno:5V led1:A", "led1:C r1:1", "r1:2 uno:GND.2"],
    );
    expect(resolve(p, { outputs: {} }).parts.led1?.lit).toBe(true);
  });

  it("drive each RGB channel separately", () => {
    const p = circuit(
      [
        { id: "rgb", type: "rgb-led" },
        { id: "r1", type: "resistor" },
        { id: "r2", type: "resistor" },
        { id: "r3", type: "resistor" },
      ],
      [
        "uno:9 r1:1",
        "r1:2 rgb:R",
        "uno:10 r2:1",
        "r2:2 rgb:G",
        "uno:11 r3:1",
        "r3:2 rgb:B",
        "rgb:COM uno:GND.1",
      ],
    );
    expect(
      resolve(p, { outputs: { D9: true, D10: false, D11: true } }).parts.rgb?.channels,
    ).toEqual({ red: true, green: false, blue: true });
  });
});

describe("push button", () => {
  // Button between D2 and GND, read with INPUT_PULLUP: the standard lesson wiring.
  const p = (pressed: boolean) =>
    circuit(
      [{ id: "btn", type: "pushbutton", props: { pressed } }],
      ["uno:2 btn:1.l", "btn:2.r uno:GND.1"],
    );

  it("connects its two sides only while pressed", () => {
    expect(resolve(p(false), { outputs: {}, pullups: ["D2"] }).inputs.D2).toBe(true);
    expect(resolve(p(true), { outputs: {}, pullups: ["D2"] }).inputs.D2).toBe(false);
  });

  it("joins the legs on the same side even when released", () => {
    const q = circuit([{ id: "btn", type: "pushbutton" }], ["uno:2 btn:1.l", "btn:1.r uno:GND.1"]);
    expect(resolve(q, { outputs: {}, pullups: ["D2"] }).inputs.D2).toBe(false);
  });

  it("reads HIGH through an external pull-down when wired to 5V", () => {
    const q = (pressed: boolean) =>
      circuit(
        [
          { id: "btn", type: "pushbutton", props: { pressed } },
          { id: "rdown", type: "resistor", props: { resistance: 10000 } },
        ],
        ["uno:5V btn:1.l", "btn:2.l uno:2", "uno:2 rdown:1", "rdown:2 uno:GND.1"],
      );
    expect(resolve(q(false), { outputs: {} }).inputs.D2).toBe(false);
    expect(resolve(q(true), { outputs: {} }).inputs.D2).toBe(true);
  });
});

describe("slide switch", () => {
  it("routes the middle pin to one side or the other", () => {
    const p = (position: number) =>
      circuit(
        [{ id: "sw", type: "slide-switch", props: { position } }],
        ["uno:5V sw:1", "uno:GND.1 sw:3", "sw:2 uno:7"],
      );
    expect(resolve(p(0), { outputs: {} }).inputs.D7).toBe(true);
    expect(resolve(p(1), { outputs: {} }).inputs.D7).toBe(false);
  });
});

describe("loads", () => {
  it("buzzer and servo are active when their signal is driven and grounded", () => {
    const p = circuit(
      [
        { id: "bz", type: "buzzer" },
        { id: "sv", type: "servo" },
      ],
      ["uno:8 bz:2", "bz:1 uno:GND.1", "uno:9 sv:PWM", "sv:GND uno:GND.2", "sv:V+ uno:5V"],
    );
    expect(resolve(p, { outputs: { D8: true, D9: true } }).parts).toMatchObject({
      bz: { active: true },
      sv: { active: true },
    });
    expect(resolve(p, { outputs: { D8: false } }).parts.bz?.active).toBe(false);
  });
});
