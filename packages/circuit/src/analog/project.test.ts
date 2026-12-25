import { describe, expect, it } from "vitest";
import { PARTS, partDef } from "../parts";
import { resolve, type BoardState, type Resolution } from "../resolve";
import { blinkCircuit, circuit } from "../testing";
import { ANALOG_PARTS } from "./parts";
import { AnalogCircuit, hasAnalogParts, mergeAnalog, solveAnalog } from "./project";
import { ANALOG_PART_DEFS } from "./register";

const out = (outputs: BoardState["outputs"], pullups: BoardState["pullups"] = []): BoardState => ({
  outputs,
  pullups,
});

describe("analog parts in the playground catalog", () => {
  it("registers every analog part except the resistor the playground already has", () => {
    const types = ANALOG_PARTS.map((p) => p.type).filter((t) => t !== "resistor");
    expect(ANALOG_PART_DEFS.map((d) => d.type)).toEqual(types);
    for (const def of ANALOG_PART_DEFS) {
      expect(PARTS[def.type]).toBe(def);
      expect(def.element).toBe(`iotsprout-analog-${def.type}`);
      expect(["analog", "power"]).toContain(def.group);
      expect(def.pins.map((p) => p.name)).toEqual(def.analog!.pins.map((p) => p.name));
    }
    expect(PARTS.resistor!.analog).toBeUndefined();
  });
});

describe("resolve() with analog parts", () => {
  it("leaves digital-only circuits to the level-based resolver", () => {
    const blink = blinkCircuit();
    expect(hasAnalogParts(blink)).toBe(false);
    expect(solveAnalog(blink, out({ D13: true }))).toBeUndefined();
    const r = resolve(blink, out({ D13: true }));
    expect(r.parts.led1).toEqual({ lit: true });
    expect(r.analogError).toBeUndefined();
  });

  it("divides a 9 V battery with two playground resistors: 9·1k/(2k + 1.7 Ω) on A0", () => {
    const p = circuit(
      [
        { id: "bat", type: "battery-9v" },
        { id: "r1", type: "resistor", props: { resistance: 1000 } },
        { id: "r2", type: "resistor", props: { resistance: 1000 } },
      ],
      ["bat:+ r1:1", "r1:2 r2:1", "r2:2 bat:-", "bat:- uno:GND.1", "r1:2 uno:A0"],
    );
    // I = 9 / 2001.7 Ω = 4.4962 mA, so A0 = 4.496 V.
    expect(resolve(p, out({})).analog.A0).toBeCloseTo(4.496, 2);
  });

  it("an NPN switch driven from D13 lights an LED on its collector only while D13 is HIGH", () => {
    // 5V → 220 Ω → LED → 2N2222 collector; D13 → 1 kΩ → base; emitter to GND.
    const p = circuit(
      [
        { id: "r1", type: "resistor", props: { resistance: 220 } },
        { id: "led1", type: "led" },
        { id: "q1", type: "bjt-2n2222" },
        { id: "rb", type: "resistor", props: { resistance: 1000 } },
      ],
      ["uno:5V r1:1", "r1:2 led1:A", "led1:C q1:C", "q1:E uno:GND.1", "uno:13 rb:1", "rb:2 q1:B"],
    );
    expect(resolve(p, out({ D13: true })).parts.led1?.lit).toBe(true);
    expect(resolve(p, out({ D13: false })).parts.led1?.lit).toBe(false);
  });

  it("the level-based resolver alone could not light that LED (its cathode is not grounded)", () => {
    const p = circuit(
      [
        { id: "r1", type: "resistor", props: { resistance: 220 } },
        { id: "led1", type: "led" },
      ],
      ["uno:5V r1:1", "r1:2 led1:A"],
    );
    expect(resolve(p, out({})).parts.led1?.lit).toBe(false);
  });

  it("a board input reads an NPN pulling it low against INPUT_PULLUP", () => {
    const p = (base: string) =>
      circuit(
        [
          { id: "q1", type: "bjt-bc547" },
          { id: "rb", type: "resistor", props: { resistance: 10000 } },
        ],
        ["uno:2 q1:C", "q1:E uno:GND.1", `${base} rb:1`, "rb:2 q1:B"],
      );
    expect(resolve(p("uno:5V"), out({}, ["D2"])).inputs.D2).toBe(false);
    expect(resolve(p("uno:GND.2"), out({}, ["D2"])).inputs.D2).toBe(true);
  });

  it("a 7805 fed from a 9 V battery gives 5 V: 2.5 V on A0 through a 10k/10k divider", () => {
    const p = circuit(
      [
        { id: "bat", type: "battery-9v" },
        { id: "u1", type: "regulator-7805" },
        { id: "r1", type: "resistor", props: { resistance: 10000 } },
        { id: "r2", type: "resistor", props: { resistance: 10000 } },
        { id: "r3", type: "resistor", props: { resistance: 220 } },
        { id: "led1", type: "led", props: { color: "green" } },
      ],
      [
        "bat:+ u1:IN",
        "bat:- u1:GND",
        "u1:GND uno:GND.1",
        "u1:OUT r1:1",
        "r1:2 r2:1",
        "r2:2 uno:GND.2",
        "r1:2 uno:A0",
        "u1:OUT r3:1",
        "r3:2 led1:A",
        "led1:C uno:GND.3",
      ],
    );
    const r = resolve(p, out({}));
    expect(r.analog.A0).toBeGreaterThan(2.45);
    expect(r.analog.A0).toBeLessThan(2.55);
    expect(r.parts.led1?.lit).toBe(true);
  });

  it("a battery, resistor and LED wired to nothing else light the LED", () => {
    const p = circuit(
      [
        { id: "bat", type: "battery-9v" },
        { id: "r1", type: "resistor", props: { resistance: 470 } },
        { id: "led1", type: "led" },
      ],
      ["bat:+ r1:1", "r1:2 led1:A", "led1:C bat:-"],
    );
    const r = resolve(p, out({}));
    expect(r.analogError).toBeUndefined();
    expect(r.parts.led1?.lit).toBe(true);
  });

  it("a potentiometer still divides 5 V when the circuit is solved in analog", () => {
    const p = circuit(
      [
        { id: "pot", type: "potentiometer", props: { value: 512 } },
        { id: "c1", type: "capacitor-ceramic" },
      ],
      ["uno:5V pot:VCC", "pot:GND uno:GND.1", "pot:SIG uno:A0", "uno:A0 c1:1", "c1:2 uno:GND.2"],
    );
    // 5 · 512/1023 = 2.502 V; the capacitor is open in DC.
    expect(resolve(p, out({})).analog.A0).toBeCloseTo(2.502, 2);
  });

  it("drives a 3.3 V board's pins at 3.3 V: 3.3·1k/(2k + 40 Ω) on A0", () => {
    const board = partDef("nano-rp2040-connect").board!;
    const [d2, a0] = [board.simPin("D2")!, board.simPin("A0")!];
    const p = circuit(
      [
        { id: "r1", type: "resistor", props: { resistance: 1000 } },
        { id: "r2", type: "resistor", props: { resistance: 1000 } },
        { id: "c1", type: "capacitor-ceramic" },
      ],
      [
        "uno:D2 r1:1",
        "r1:2 uno:A0",
        "uno:A0 r2:1",
        "r2:2 uno:GND.1",
        "uno:A0 c1:1",
        "c1:2 uno:GND.2",
      ],
      "nano-rp2040-connect",
    );
    expect(resolve(p, out({ [d2]: true })).analog[a0]).toBeCloseTo(1.618, 2);
  });

  it("keeps the level-based answer and reports the error when the solver fails", () => {
    const levels: Resolution = {
      parts: { led1: { lit: true } },
      inputs: { D2: true },
      analog: {},
      netLevels: [],
    };
    expect(mergeAnalog(levels, { parts: {}, inputs: {}, analog: {}, error: "boom" })).toEqual({
      ...levels,
      analogError: "boom",
    });
  });
});

describe("AnalogCircuit in simulated time", () => {
  // D9 → 10 kΩ → A0, 100 µF electrolytic from A0 to GND: τ = (10 kΩ + 25 Ω pin) · 100 µF.
  const rc = () =>
    circuit(
      [
        { id: "r1", type: "resistor", props: { resistance: 10000 } },
        { id: "c1", type: "capacitor-electrolytic", props: { capacitance: 100e-6 } },
      ],
      ["uno:9 r1:1", "r1:2 uno:A0", "uno:A0 c1:+", "c1:- uno:GND.1"],
    );
  const TAU_MS = 10025 * 100e-6 * 1000;

  it("charges along 5·(1 − e^(−t/τ)) after D9 goes HIGH, and discharges after it goes LOW", () => {
    const c = new AnalogCircuit(rc());
    expect(c.reactive).toBe(true);
    const board = out({ D9: true });
    c.modes({ outputs: ["D9"] }, 0);
    c.pin("D9", true, 0);
    for (const k of [1, 2, 3]) {
      const v = c.frame(k * TAU_MS, board).analog.A0!;
      expect(Math.abs(v - 5 * (1 - Math.exp(-k)))).toBeLessThan(0.01);
    }
    c.pin("D9", false, 3 * TAU_MS);
    const v3 = 5 * (1 - Math.exp(-3));
    const v = c.frame(4 * TAU_MS, out({ D9: false })).analog.A0!;
    expect(Math.abs(v - v3 * Math.exp(-1))).toBeLessThan(0.01);
  });

  it("follows a pin blinking faster than τ: the capacitor settles near the average", () => {
    const c = new AnalogCircuit(rc());
    c.modes({ outputs: ["D9"] }, 0);
    for (let k = 0; k < 400; k++) c.pin("D9", k % 2 === 0, k * 50);
    const v = c.frame(400 * 50, out({ D9: false })).analog.A0!;
    expect(v).toBeGreaterThan(2.2);
    expect(v).toBeLessThan(2.8);
  });

  it("a project without analog parts is inactive", () => {
    expect(new AnalogCircuit(blinkCircuit()).active).toBe(false);
  });
});

describe("review fixes: AnalogCircuit", () => {
  it("a logic output keeps driving during transient steps: NOT gate → 1 kΩ → 10 µF reaches 5 V after 10 τ", () => {
    const p = circuit(
      [
        { id: "g1", type: "logic-not" },
        { id: "r1", type: "resistor", props: { resistance: 1000 } },
        { id: "c1", type: "capacitor-electrolytic", props: { capacitance: 10e-6 } },
      ],
      ["g1:Y r1:1", "r1:2 c1:+", "c1:- uno:GND.1", "r1:2 uno:A0"],
    );
    const c = new AnalogCircuit(p);
    const board: BoardState = { outputs: {}, driven: { "g1:Y": true } };
    c.frame(0, board);
    // τ = 1 kΩ × 10 µF = 10 ms; after 100 ms the capacitor is within 5·e^-10 of 5 V.
    expect(c.frame(100, board).analog.A0).toBeCloseTo(5, 1);
  });
});

describe("review fixes: errors", () => {
  it("a bad prop (capacitance 0) reports a part error instead of throwing from resolve()", () => {
    const p = circuit(
      [
        { id: "r1", type: "resistor", props: { resistance: 1000 } },
        { id: "c1", type: "capacitor-ceramic", props: { capacitance: 0 } },
      ],
      ["uno:5V r1:1", "r1:2 c1:1", "c1:2 uno:GND.1"],
    );
    let r: Resolution | undefined;
    expect(() => (r = resolve(p, out({})))).not.toThrow();
    expect(r!.analogError).toMatch(/c1/);
    expect(r!.analogError).toMatch(/capacitance/);
  });

  it.each([
    ["5V wired to GND", "uno:5V uno:GND.1", /5V.*GND|GND.*5V/],
    ["5V wired to 3.3V", "uno:5V uno:3.3V", /5V.*3\.3V|3\.3V.*5V/],
  ])("reports a supply short: %s", (_name, wire, names) => {
    const p = circuit(
      [{ id: "c1", type: "capacitor-ceramic" }],
      [wire, "uno:5V c1:1", "c1:2 uno:GND.2"],
    );
    const r = resolve(p, out({}));
    expect(r.analogError).toMatch(/short/i);
    expect(r.analogError).toMatch(names);
  });

  it("a failed transient step is reported once, then the circuit restarts from its DC point", () => {
    const p = circuit(
      [
        { id: "r1", type: "resistor", props: { resistance: 1000 } },
        { id: "c1", type: "capacitor-ceramic", props: { capacitance: 1e-6 } },
      ],
      ["uno:5V r1:1", "r1:2 c1:1", "c1:2 uno:GND.1", "r1:2 uno:A0"],
    );
    const c = new AnalogCircuit(p);
    const board = out({});
    expect(c.frame(0, board).error).toBeUndefined();
    // One step that does not converge, as a stiff moment would.
    (c as unknown as { transient: unknown }).transient = {
      time: 0,
      step() {
        throw new Error("did not converge");
      },
    };
    expect(c.frame(10, board).error).toMatch(/did not converge/);
    const next = c.frame(20, board);
    expect(next.error).toBeUndefined();
    // Restarted from the DC point: the capacitor sits at 5 V.
    expect(next.analog.A0).toBeCloseTo(5, 2);
  });
});

describe("meters", () => {
  const reading = (r: Resolution, id: string) => r.parts[id]?.reading;
  /** 5 V (or a pin) → ammeter → 1 kΩ → GND, with a voltmeter across the resistor. */
  const measured = (from: string) =>
    circuit(
      [
        { id: "am", type: "ammeter" },
        { id: "vm", type: "voltmeter" },
        { id: "r1", type: "resistor", props: { resistance: 1000 } },
      ],
      [`uno:${from} am:A`, "am:COM r1:1", "r1:2 uno:GND.1", "vm:V r1:1", "vm:COM uno:GND.1"],
    );

  it("read the voltage across and the current through a resistor", () => {
    const r = resolve(measured("5V"), out({}));
    expect(reading(r, "vm")).toBeCloseTo(5, 2);
    expect(reading(r, "am")).toBeCloseTo(0.005, 5);
  });

  it("read negative with the leads swapped, and nothing with a lead loose", () => {
    const bat = { id: "bat", type: "battery-9v" };
    const vm = { id: "vm", type: "voltmeter" };
    const swapped = circuit([bat, vm], ["bat:+ vm:COM", "bat:- vm:V"]);
    expect(reading(resolve(swapped, out({})), "vm")).toBeCloseTo(-9, 2);
    const loose = circuit([bat, vm], ["bat:+ vm:V"]);
    expect(reading(resolve(loose, out({})), "vm")).toBeUndefined();
  });

  it("average a PWM pin over time while the LEDs still count it as on", () => {
    const c = new AnalogCircuit(measured("9"));
    c.modes({ outputs: ["D9"] }, 0);
    // 25 % duty at 500 Hz for 1 s.
    for (let ms = 0; ms < 1000; ms += 2) {
      c.pin("D9", true, ms);
      c.pin("D9", false, ms + 0.5);
    }
    const f = c.frame(1000, out({ D9: true }));
    // The pin's 25 Ω driver drops 0.12 V of the 5 V.
    expect(f.parts.vm!.reading).toBeCloseTo(0.25 * 5 * (1000 / 1025), 1);
    expect(f.parts.am!.reading).toBeCloseTo((0.25 * 5) / 1025, 4);
    expect(c.frame(1500, out({})).parts.vm!.reading).toBeCloseTo(0, 6);
  });

  it("average a signal generator to its DC offset", () => {
    const p = circuit(
      [
        { id: "sg", type: "signal-generator", props: { frequency: 100, amplitude: 2, offset: 1 } },
        { id: "vm", type: "voltmeter" },
      ],
      ["sg:OUT vm:V", "sg:GND vm:COM"],
    );
    const c = new AnalogCircuit(p);
    expect(c.frame(400, out({})).parts.vm!.reading).toBeCloseTo(1, 1);
  });

  it("a photodiode in reverse bias passes 50 nA per lux", () => {
    const p = (lux: number) =>
      circuit(
        [
          { id: "pd", type: "photodiode", props: { lux } },
          { id: "r1", type: "resistor", props: { resistance: 47000 } },
        ],
        ["uno:5V pd:K", "pd:A r1:1", "r1:2 uno:GND.1", "pd:A uno:A0"],
      );
    expect(resolve(p(1000), out({})).analog.A0).toBeCloseTo(2.35, 1);
    expect(resolve(p(0), out({})).analog.A0).toBeCloseTo(0, 1);
  });
});
