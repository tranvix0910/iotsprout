import { readFileSync } from "node:fs";
import { ARDUINO_PINS, AvrRunner, loadHex, pinOf } from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { ntcRatio } from "./parts";
import { resolve, type BoardState } from "./resolve";
import type { Project } from "./schema";
import { circuit } from "./testing";

// Catalog parts whose behaviour the resolver expresses, driven by real compiled sketches.

const fixture = (name: string) =>
  new AvrRunner(
    loadHex(
      readFileSync(new URL(`../../sim-core/test/fixtures/${name}.hex`, import.meta.url), "utf8"),
    ),
  );

/** Board outputs → circuit → board inputs. Pins the circuit leaves alone float again. */
function step(runner: AvrRunner, project: Project) {
  const board: BoardState = { outputs: {} };
  for (const p of ARDUINO_PINS) {
    const { port, bit } = pinOf(p);
    const ddr = runner.cpu.data[runner.ports[port].portConfig.DDR] ?? 0;
    if ((ddr & (1 << bit)) !== 0) board.outputs[p] = runner.readPin(p);
  }
  const res = resolve(project, board);
  for (const p of ARDUINO_PINS) {
    const high = res.inputs[p];
    if (high === undefined) runner.releasePin(p);
    else runner.setPin(p, high);
  }
  for (const [pin, volts] of Object.entries(res.analog))
    if (volts !== undefined) runner.setAnalog(pin as (typeof ARDUINO_PINS)[number], volts);
  return res;
}

const lastLine = (serial: string) => serial.trim().split(/\r?\n/).at(-1) ?? "";

/** The button sketch: D2 has INPUT_PULLUP and D13 goes HIGH while D2 reads LOW. */
function d13WithD2Wiring(project: Project): boolean {
  const runner = fixture("button");
  runner.runFor(5);
  step(runner, project);
  runner.runFor(5);
  step(runner, project);
  return runner.readPin("D13");
}

describe("catalog parts with real firmware", () => {
  it("7-segment (4 digits, common anode) lights only the selected digit's segments", () => {
    const runner = fixture("seven_segment");
    const segs = ["A", "B", "C", "D", "E", "F", "G", "DP"];
    const project = circuit(
      [{ id: "disp", type: "7segment-4" }, ...segs.map((s) => ({ id: `r${s}`, type: "resistor" }))],
      [
        ...segs.flatMap((s, i) => [`uno:${i + 2} r${s}:1`, `r${s}:2 disp:${s}`]),
        "uno:10 disp:DIG1",
        "uno:11 disp:DIG2",
        "uno:12 disp:DIG3",
        "uno:13 disp:DIG4",
      ],
    );
    runner.runFor(5);
    const lit = step(runner, project).parts.disp?.channels ?? {};
    const on = Object.entries(lit)
      .filter(([, v]) => v)
      .map(([k]) => k)
      .sort();
    expect(on).toEqual(["DIG1.B", "DIG1.C"]);
  });

  it("1-digit 7-segment (common anode) lights segments driven LOW", () => {
    const runner = fixture("seven_segment");
    const project = circuit(
      [
        { id: "disp", type: "7segment" },
        { id: "r", type: "resistor" },
      ],
      ["uno:5V disp:COM.1", "uno:3 r:1", "r:2 disp:B", "uno:2 disp:A"],
    );
    runner.runFor(5);
    const ch = step(runner, project).parts.disp?.channels;
    expect(ch?.B).toBe(true); // D3 is LOW ("1" uses B)
    expect(ch?.A).toBe(false); // D2 is HIGH
  });

  it("LED bar graph segment follows Blink", () => {
    const runner = fixture("blink");
    const project = circuit(
      [
        { id: "bar", type: "led-bar-graph" },
        { id: "r", type: "resistor" },
      ],
      ["uno:13 r:1", "r:2 bar:A3", "bar:C3 uno:GND.1"],
    );
    let on = 0;
    for (let ms = 0; ms < 1000; ms += 5) {
      runner.runFor(5);
      if (step(runner, project).parts.bar?.channels?.["3"]) on++;
    }
    expect(on / 200).toBeGreaterThan(0.4);
    expect(on / 200).toBeLessThan(0.6);
  });

  it("DIP switch: only the switch that is on pulls D2 low", () => {
    const wiring = (bits: number) =>
      circuit(
        [{ id: "dip", type: "dip-switch-8", props: { bits } }],
        ["uno:2 dip:3a", "dip:3b uno:GND.1"],
      );
    expect(d13WithD2Wiring(wiring(0))).toBe(false);
    expect(d13WithD2Wiring(wiring(0b0000_0001))).toBe(false); // switch 1 is not wired
    expect(d13WithD2Wiring(wiring(0b0000_0100))).toBe(true);
  });

  it("6 mm push button joins its sides while pressed", () => {
    const wiring = (pressed: boolean) =>
      circuit(
        [{ id: "b", type: "pushbutton-6mm", props: { pressed } }],
        ["uno:2 b:1.l", "b:2.r uno:GND.1"],
      );
    expect(d13WithD2Wiring(wiring(false))).toBe(false);
    expect(d13WithD2Wiring(wiring(true))).toBe(true);
  });

  it("tilt switch reads LOW upright and HIGH (pull-up) when tilted", () => {
    const wiring = (tilted: boolean) =>
      circuit(
        [{ id: "t", type: "tilt-switch", props: { tilted } }],
        ["uno:5V t:VCC", "t:GND uno:GND.1", "t:OUT uno:2"],
      );
    expect(d13WithD2Wiring(wiring(false))).toBe(true);
    expect(d13WithD2Wiring(wiring(true))).toBe(false);
  });

  it("an upright tilt switch does not turn off an LED elsewhere in the circuit", () => {
    for (const tilted of [false, true]) {
      const project = circuit(
        [
          { id: "t", type: "tilt-switch", props: { tilted } },
          { id: "r", type: "resistor" },
          { id: "led", type: "led" },
        ],
        [
          "uno:5V t:VCC",
          "t:GND uno:GND.1",
          "t:OUT uno:2",
          "uno:13 r:1",
          "r:2 led:A",
          "led:C uno:GND.2",
        ],
      );
      const res = resolve(project, { outputs: { D13: true } });
      expect(res.parts.led?.lit).toBe(true);
      expect(res.inputs.D2).toBe(tilted);
    }
  });

  it("joystick SEL is active low and the rotary encoder button too", () => {
    for (const type of ["analog-joystick", "rotary-encoder"]) {
      const wiring = (pressed: boolean) =>
        circuit(
          [{ id: "j", type, props: { pressed } }],
          [`uno:2 j:${type === "analog-joystick" ? "SEL" : "SW"}`, "j:GND uno:GND.1"],
        );
      expect(d13WithD2Wiring(wiring(false))).toBe(false);
      expect(d13WithD2Wiring(wiring(true))).toBe(true);
    }
  });

  const analogA0 = (project: Project) => {
    const runner = fixture("analog_read");
    let serial = "";
    runner.onSerial((t) => (serial += t));
    step(runner, project);
    runner.runFor(100);
    return Number(lastLine(serial));
  };

  it("joystick axes: VERT reads 1023 up, HORZ reads 0 right, both ~512 at rest", () => {
    const stick = (x: number, y: number, pin: string) =>
      circuit(
        [{ id: "j", type: "analog-joystick", props: { x, y } }],
        ["uno:5V j:VCC", "j:GND uno:GND.1", `j:${pin} uno:A0`],
      );
    expect(analogA0(stick(0, 1, "VERT"))).toBe(1023);
    expect(analogA0(stick(0, -1, "VERT"))).toBe(0);
    expect(analogA0(stick(-1, 0, "HORZ"))).toBe(0);
    expect(analogA0(stick(1, 0, "HORZ"))).toBe(1023);
    expect(Math.abs(analogA0(stick(0, 0, "VERT")) - 512)).toBeLessThanOrEqual(1);
  });

  it("slide potentiometer's value reaches analogRead", () => {
    const project = circuit(
      [{ id: "s", type: "slide-potentiometer", props: { value: 700 } }],
      ["uno:5V s:VCC", "s:GND uno:GND.1", "s:SIG uno:A0"],
    );
    expect(Math.abs(analogA0(project) - 700)).toBeLessThanOrEqual(2);
  });

  it("NTC sensor: the documented Beta sketch prints the set temperature", () => {
    for (const temperature of [-10, 24, 60]) {
      const runner = fixture("ntc");
      let serial = "";
      runner.onSerial((t) => (serial += t));
      step(
        runner,
        circuit(
          [{ id: "ntc", type: "ntc-temperature-sensor", props: { temperature } }],
          ["uno:5V ntc:VCC", "ntc:GND uno:GND.1", "ntc:OUT uno:A0"],
        ),
      );
      runner.runFor(100);
      // 10-bit ADC steps are ~0.1 °C near room temperature, coarser at the ends.
      expect(Math.abs(Number(lastLine(serial)) - temperature)).toBeLessThan(0.6);
    }
    expect(ntcRatio(25, 3950)).toBeCloseTo(0.5);
  });

  it("4x4 keypad: the Keypad library reads the key that is held", () => {
    const runner = fixture("keypad");
    let serial = "";
    runner.onSerial((t) => (serial += t));
    const project = (pressed: string) =>
      circuit(
        [{ id: "kp", type: "membrane-keypad", props: { pressed } }],
        [
          "kp:R1 uno:9",
          "kp:R2 uno:8",
          "kp:R3 uno:7",
          "kp:R4 uno:6",
          "kp:C1 uno:5",
          "kp:C2 uno:4",
          "kp:C3 uno:3",
          "kp:C4 uno:2",
        ],
      );
    // Keypad pulses a column by switching it to OUTPUT LOW and back to INPUT. The pin value
    // does not change, only DDR does, so re-resolve on every port write, not on pin edges.
    let current = project("");
    for (const port of [runner.ports.B, runner.ports.C, runner.ports.D])
      port.addListener(() => step(runner, current));
    for (const key of ["5", "#", "D"]) {
      current = project(key);
      step(runner, current);
      runner.runFor(100);
      current = project("");
      step(runner, current);
      runner.runFor(100);
    }
    expect(serial.trim().split(/\r?\n/)).toEqual(["5", "#", "D"]);
  });

  it("relay: coil current reports active, and energized moves the poles to NO", () => {
    const wiring = (energized: boolean) =>
      circuit(
        [
          { id: "k", type: "relay", props: { energized } },
          { id: "r", type: "resistor" },
          { id: "led1", type: "led" },
          { id: "led2", type: "led" },
          { id: "r2", type: "resistor" },
        ],
        [
          "uno:13 k:COIL1",
          "k:COIL2 uno:GND.1",
          "uno:5V k:P1",
          "k:NO1 r:1",
          "r:2 led1:A",
          "led1:C uno:GND.2",
          "k:NC1 r2:1",
          "r2:2 led2:A",
          "led2:C uno:GND.3",
        ],
      );
    const runner = fixture("blink");
    let energized = false;
    const seen = { onNo: 0, onNc: 0, active: 0 };
    for (let ms = 0; ms < 1000; ms += 5) {
      runner.runFor(5);
      const res = step(runner, wiring(energized));
      // Stand-in for the relay model: the coil state moves the contacts.
      energized = res.parts.k?.active === true;
      const after = step(runner, wiring(energized));
      if (energized) seen.active++;
      if (after.parts.led1?.lit) seen.onNo++;
      if (after.parts.led2?.lit) seen.onNc++;
      expect(after.parts.led1?.lit).toBe(energized);
      expect(after.parts.led2?.lit).toBe(!energized);
    }
    expect(seen.active).toBeGreaterThan(50);
    expect(seen.onNc).toBeGreaterThan(50);
  });
});
