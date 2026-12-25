import { describe, expect, it } from "vitest";
import {
  ANALOG_PARTS,
  Circuit,
  Transient,
  analogPart,
  buildPart,
  resistor,
  solveDc,
  vsource,
  type AnalogPartDef,
} from "./index";

const REQUIRED = [
  "resistor",
  "capacitor-ceramic",
  "capacitor-electrolytic",
  "inductor",
  "diode",
  "diode-1n4007",
  "diode-1n4148",
  "diode-1n5817",
  "diode-1n5819",
  "zener-1n4733",
  "bjt-2n2222",
  "bjt-2n3055",
  "bjt-2n3906",
  "bjt-bc547",
  "bjt-bc557",
  "mosfet-2n7000",
  "mosfet-irf540",
  "mosfet-irf9540",
  "mosfet-fqp27p06",
  "opamp-ideal",
  "opamp-lm324",
  "opamp-lm358",
  "opamp-lm741",
  "opamp-tl072",
  "opto-4n25",
  "opto-pc817",
  "regulator-7805",
  "regulator-7812",
  "regulator-7905",
  "regulator-lm317",
  "battery-9v",
  "battery-aa",
  "battery-cr2032",
  "power-supply",
  "signal-generator",
  "voltmeter",
  "ammeter",
  "photodiode",
];

/** Places `def` with every pin on its own net, plus extra elements, and solves. */
const place = (def: AnalogPartDef, props: Record<string, unknown> = {}) =>
  buildPart(def, "U", { ...def.defaults, ...props }, (pin) => `U.${pin}`);

describe("analog part catalog", () => {
  it("has every part in the task, once", () => {
    const types = ANALOG_PARTS.map((p) => p.type);
    expect([...types].sort()).toEqual([...REQUIRED].sort());
    expect(new Set(types).size).toBe(types.length);
  });

  it.each(ANALOG_PARTS.map((p) => [p.type, p] as const))(
    "%s has unique pins on its outline and a self-contained SVG of its size",
    (_type, def) => {
      const names = def.pins.map((p) => p.name);
      expect(new Set(names).size).toBe(names.length);
      for (const pin of def.pins) {
        expect(pin.x).toBeGreaterThanOrEqual(0);
        expect(pin.x).toBeLessThanOrEqual(def.width);
        expect(pin.y).toBeGreaterThanOrEqual(0);
        expect(pin.y).toBeLessThanOrEqual(def.height);
      }
      const svg = def.svg(def.defaults ?? {});
      expect(svg.startsWith("<svg ")).toBe(true);
      expect(svg.endsWith("</svg>")).toBe(true);
      expect(svg).toContain(`viewBox="0 0 ${def.width} ${def.height}"`);
      expect(svg).not.toMatch(/<script|href=|url\(/i);
      expect(def.label.length).toBeGreaterThan(0);
    },
  );

  it.each(ANALOG_PARTS.map((p) => [p.type, p] as const))(
    "%s builds elements whose terminals are its pins' nets",
    (_type, def) => {
      const elements = place(def);
      expect(elements.length).toBeGreaterThan(0);
      const nets = new Set(def.pins.map((p) => `U.${p.name}`));
      for (const e of elements) {
        expect(e.id.startsWith("U")).toBe(true);
        for (const n of e.terminals) expect(nets.has(n) || n === "0").toBe(true);
      }
    },
  );

  it("looks parts up by type", () => {
    expect(analogPart("regulator-7805")?.label).toBe("7805 regulator (5 V)");
    expect(analogPart("nope")).toBeUndefined();
  });

  it("uses the resistance value property: two resistor parts make a divider", () => {
    const def = analogPart("resistor")!;
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", 9));
    const nets = (a: string, b: string) => (pin: string) => (pin === "1" ? a : b);
    for (const e of buildPart(def, "R1", { resistance: 2000 }, nets("in", "mid"))) c.add(e);
    for (const e of buildPart(def, "R2", { resistance: 1000 }, nets("mid", "0"))) c.add(e);
    expect(solveDc(c).v("mid")).toBeCloseTo(3, 6);
  });

  it("maps the 7805 pins IN, GND, OUT to the regulator", () => {
    const def = analogPart("regulator-7805")!;
    expect(def.pins.map((p) => p.name)).toEqual(["IN", "GND", "OUT"]);
    const c = new Circuit();
    c.add(vsource("V1", "vin", "0", 9));
    const net = (pin: string) => ({ IN: "vin", GND: "0", OUT: "out" })[pin]!;
    for (const e of buildPart(def, "U1", {}, net)) c.add(e);
    c.add(resistor("RL", "out", "0", 100));
    expect(solveDc(c).v("out")).toBeCloseTo(5, 1);
  });

  it("uses the TO-92 pinouts from the datasheets", () => {
    expect(analogPart("bjt-2n2222")!.pins.map((p) => p.name)).toEqual(["E", "B", "C"]);
    expect(analogPart("bjt-bc547")!.pins.map((p) => p.name)).toEqual(["C", "B", "E"]);
    expect(analogPart("mosfet-2n7000")!.pins.map((p) => p.name)).toEqual(["S", "G", "D"]);
    expect(analogPart("mosfet-irf540")!.pins.map((p) => p.name)).toEqual(["G", "D", "S"]);
    expect(analogPart("regulator-lm317")!.pins.map((p) => p.name)).toEqual(["ADJ", "OUT", "IN"]);
    expect(analogPart("regulator-7905")!.pins.map((p) => p.name)).toEqual(["GND", "IN", "OUT"]);
  });

  it("an LM358 with only amplifier A wired solves: unused sections add nothing", () => {
    const def = analogPart("opamp-lm358")!;
    const wired: Record<string, string> = {
      "OUT A": "out",
      "IN- A": "out",
      "IN+ A": "in",
      "V-": "0",
      "V+": "vcc",
    };
    const c = new Circuit();
    c.add(vsource("VCC", "vcc", "0", 5));
    c.add(vsource("VI", "in", "0", 2));
    const elements = buildPart(
      def,
      "U1",
      {},
      (pin) => wired[pin],
      (pin) => pin in wired,
    );
    for (const e of elements) c.add(e);
    c.add(resistor("RL", "out", "0", 10e3));
    expect(solveDc(c).v("out")).toBeCloseTo(2, 2);
  });

  it("a two-pin part with a loose lead adds nothing", () => {
    const def = analogPart("capacitor-ceramic")!;
    const elements = buildPart(
      def,
      "C1",
      {},
      (p) => `n${p}`,
      (p) => p === "1",
    );
    expect(elements).toEqual([]);
  });

  it("draws resistor colour bands from the value: 4.7 kΩ is yellow, violet, red", () => {
    const svg = analogPart("resistor")!.svg({ resistance: 4700 });
    const bands = [...svg.matchAll(/data-band="([a-z]+)"/g)].map((m) => m[1]);
    expect(bands.slice(0, 3)).toEqual(["yellow", "violet", "red"]);
  });
});

describe("value presets", () => {
  it("offer the default of each preset prop, and capacitors from pF to mF", () => {
    for (const def of ANALOG_PARTS)
      for (const [prop, { values }] of Object.entries(def.presets ?? {})) {
        expect(values).toContain(def.defaults?.[prop]);
        expect(new Set(values).size).toBe(values.length);
      }
    expect(analogPart("capacitor-ceramic")!.presets!.capacitance!.values).toContain(100e-9);
    expect(analogPart("capacitor-electrolytic")!.presets!.capacitance!.values).toEqual([
      1e-6, 10e-6, 47e-6, 100e-6, 220e-6, 470e-6, 1000e-6,
    ]);
  });
});

describe("E-series values added for the reference parts list", () => {
  const values = (type: string, prop: string) => analogPart(type)!.presets![prop]!.values;

  it("offers 22 kΩ and 1 MΩ resistors and a 22 pF ceramic capacitor, in ascending order", () => {
    for (const [type, prop, v] of [
      ["resistor", "resistance", 22e3],
      ["resistor", "resistance", 1e6],
      ["capacitor-ceramic", "capacitance", 22e-12],
    ] as const) {
      const list = values(type, prop) as number[];
      expect(list).toContain(v);
      expect([...list].sort((a, b) => a - b)).toEqual(list);
    }
  });

  it.each([
    [22e3, (5 * 22e3) / (10e3 + 22e3)],
    [1e6, (5 * 1e6) / (10e3 + 1e6)],
  ])("a %d Ω resistor part under 10 kΩ from 5 V divides by hand calculation", (ohms, expected) => {
    const def = analogPart("resistor")!;
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", 5));
    c.add(resistor("RT", "in", "mid", 10e3));
    for (const e of buildPart(def, "RB", { resistance: ohms }, (p) => (p === "1" ? "mid" : "0")))
      c.add(e);
    // Within 0.1 mV: the 1e-12 S node conductance (GMIN) is what separates them at 1 MΩ.
    expect(solveDc(c).v("mid")).toBeCloseTo(expected, 4);
  });

  it("a 22 pF ceramic part charges through 1 MΩ with τ = 22 µs", () => {
    const def = analogPart("capacitor-ceramic")!;
    const c = new Circuit();
    c.add(vsource("V1", "in", "0", 5));
    c.add(resistor("R1", "in", "out", 1e6));
    for (const e of buildPart(def, "C1", { capacitance: 22e-12 }, (p) => (p === "1" ? "out" : "0")))
      c.add(e);
    const sim = new Transient(c, { initial: "zero" });
    let v = 0;
    for (let k = 0; k < 100; k++) v = sim.step(0.22e-6).v("out");
    expect(Math.abs(v - 5 * (1 - Math.exp(-1)))).toBeLessThan(0.02);
  });
});
