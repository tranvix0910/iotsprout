import type { Element } from "../element";
import {
  battery,
  bjt,
  capacitor,
  diode,
  inductor,
  isource,
  mosfet,
  opamp,
  optocoupler,
  regulator,
  resistor,
  vsource,
} from "../factories";
import {
  BATTERIES,
  BJTS,
  DIODES,
  MOSFETS,
  OPAMPS,
  OPTOCOUPLERS,
  PHOTODIODE,
  PHOTODIODE_AMPS_PER_LUX,
  REGULATORS,
  type BatteryModel,
  type BjtModel,
  type DiodeModel,
  type MosfetModel,
  type OpAmpModel,
  type OptocouplerModel,
  type RegulatorModel,
} from "../models";
import { waveform, type WaveformOptions } from "../devices/passive";
import {
  battery9vSvg,
  batteryAaSvg,
  benchSvg,
  ceramicSvg,
  coinCellSvg,
  diodeSvg,
  dipGeometry,
  dipSvg,
  electrolyticSvg,
  inductorSvg,
  meterSvg,
  meterText,
  opampSymbolSvg,
  photodiodeSvg,
  resistorSvg,
  text,
  to220Svg,
  to3Svg,
  to92Svg,
  waveTrace,
} from "./svg";
import { num, type AnalogPartDef, type AnalogPinDef } from "./types";

const twoLead = (a: string, b: string): AnalogPinDef[] => [
  { name: a, x: 0, y: 7 },
  { name: b, x: 60, y: 7 },
];

const resistorPart: AnalogPartDef = {
  type: "resistor",
  label: "Resistor",
  group: "passives",
  width: 60,
  height: 14,
  pins: twoLead("1", "2"),
  defaults: { resistance: 1000 },
  presets: {
    resistance: {
      unit: "Ω",
      values: [100, 220, 330, 470, 1000, 2200, 4700, 10e3, 22e3, 47e3, 100e3, 1e6],
    },
  },
  svg: (p) => resistorSvg(num(p.resistance, 1000)),
  elements: (id, p, n) => [resistor(id, n("1"), n("2"), num(p.resistance, 1000))],
};

const ceramicPart: AnalogPartDef = {
  type: "capacitor-ceramic",
  label: "Ceramic capacitor",
  group: "passives",
  width: 24,
  height: 40,
  pins: [
    { name: "1", x: 7, y: 40 },
    { name: "2", x: 17, y: 40 },
  ],
  defaults: { capacitance: 100e-9 },
  presets: {
    capacitance: { unit: "F", values: [10e-12, 22e-12, 100e-12, 1e-9, 10e-9, 100e-9, 1e-6] },
  },
  svg: (p) => ceramicSvg(num(p.capacitance, 100e-9)),
  elements: (id, p, n) => [capacitor(id, n("1"), n("2"), num(p.capacitance, 100e-9))],
};

const electrolyticPart: AnalogPartDef = {
  type: "capacitor-electrolytic",
  label: "Electrolytic capacitor",
  group: "passives",
  width: 26,
  height: 52,
  pins: [
    { name: "+", x: 8, y: 52 },
    { name: "-", x: 18, y: 52 },
  ],
  defaults: { capacitance: 100e-6 },
  presets: {
    capacitance: { unit: "F", values: [1e-6, 10e-6, 47e-6, 100e-6, 220e-6, 470e-6, 1000e-6] },
  },
  svg: (p) => electrolyticSvg(num(p.capacitance, 100e-6)),
  elements: (id, p, n) => [
    capacitor(id, n("+"), n("-"), num(p.capacitance, 100e-6), { polarized: true }),
  ],
};

const inductorPart: AnalogPartDef = {
  type: "inductor",
  label: "Inductor",
  group: "passives",
  width: 60,
  height: 14,
  pins: twoLead("1", "2"),
  defaults: { inductance: 10e-3 },
  presets: { inductance: { unit: "H", values: [10e-6, 100e-6, 1e-3, 10e-3, 100e-3] } },
  svg: (p) => inductorSvg(num(p.inductance, 10e-3)),
  elements: (id, p, n) => [inductor(id, n("1"), n("2"), num(p.inductance, 10e-3))],
};

/** Body and band colours: black epoxy for rectifiers, orange glass for the small-signal parts. */
const DIODE_LOOK: Record<DiodeModel, [string, string, string, string]> = {
  generic: ["Diode", "#1e1e1e", "#c7c7c7", "D"],
  "1N4007": ["1N4007 rectifier diode", "#1e1e1e", "#c7c7c7", "4007"],
  "1N4148": ["1N4148 signal diode", "#e0782c", "#1e1e1e", "4148"],
  "1N5817": ["1N5817 Schottky diode", "#1e1e1e", "#c7c7c7", "5817"],
  "1N5819": ["1N5819 Schottky diode", "#1e1e1e", "#c7c7c7", "5819"],
  "1N4733": ["1N4733 Zener diode (5.1 V)", "#e0782c", "#1e1e1e", "5V1"],
};

const diodePart = (model: DiodeModel, type: string): AnalogPartDef => {
  const [label, body, band, mark] = DIODE_LOOK[model];
  return {
    type,
    label,
    group: "semiconductors",
    width: 60,
    height: 14,
    pins: twoLead("A", "K"),
    svg: () => diodeSvg(body, band, mark, body === "#1e1e1e" ? "#ddd" : "#3a1d05"),
    elements: (id, _p, n) => [diode(id, n("A"), n("K"), DIODES[model])],
  };
};

const to92Pins = (names: readonly string[]): AnalogPinDef[] =>
  names.map((name, k) => ({ name, x: 7 + k * 8, y: 46 }));
const to220Pins = (names: readonly string[]): AnalogPinDef[] =>
  names.map((name, k) => ({ name, x: 10 + k * 10, y: 74 }));

/** Pinouts from each datasheet, viewed from the flat (marked) face, legs down, left to right. */
const BJT_PINS: Record<Exclude<BjtModel, "2N3055">, readonly string[]> = {
  "2N2222": ["E", "B", "C"],
  "2N3906": ["E", "B", "C"],
  BC547: ["C", "B", "E"],
  BC557: ["C", "B", "E"],
};

const bjtPart = (model: BjtModel): AnalogPartDef => {
  const kind = BJTS[model].polarity.toUpperCase();
  const base = {
    type: `bjt-${model.toLowerCase()}`,
    label: `${model} ${kind} transistor`,
    group: "semiconductors" as const,
    elements: (id: string, _p: unknown, n: (pin: string) => string): Element[] => [
      bjt(id, n("C"), n("B"), n("E"), BJTS[model]),
    ],
  };
  if (model === "2N3055") {
    return {
      ...base,
      width: 70,
      height: 50,
      pins: [
        { name: "B", x: 25, y: 50 },
        { name: "E", x: 45, y: 50 },
        { name: "C", x: 35, y: 0 },
      ],
      svg: () => to3Svg(model),
    };
  }
  const names = BJT_PINS[model];
  return {
    ...base,
    width: 30,
    height: 46,
    pins: to92Pins(names),
    svg: () => to92Svg(model, names),
  };
};

const mosfetPart = (model: MosfetModel): AnalogPartDef => {
  const channel = MOSFETS[model].polarity === "n" ? "N" : "P";
  const small = model === "2N7000";
  const names = small ? ["S", "G", "D"] : ["G", "D", "S"];
  return {
    type: `mosfet-${model.toLowerCase()}`,
    label: `${model} ${channel}-channel MOSFET`,
    group: "semiconductors",
    width: small ? 30 : 40,
    height: small ? 46 : 74,
    pins: small ? to92Pins(names) : to220Pins(names),
    svg: () => (small ? to92Svg(model, names) : to220Svg(model, names)),
    elements: (id, _p, n) => [mosfet(id, n("D"), n("G"), n("S"), MOSFETS[model])],
  };
};

/** A DIP part whose pins are named in package order. */
const dipPins = (names: readonly string[]): AnalogPinDef[] =>
  dipGeometry(names.length).pins.map((pos, k) => ({ name: names[k]!, ...pos }));

const DUAL = ["OUT A", "IN- A", "IN+ A", "V-", "IN+ B", "IN- B", "OUT B", "V+"] as const;
const QUAD = [
  "OUT A",
  "IN- A",
  "IN+ A",
  "V+",
  "IN+ B",
  "IN- B",
  "OUT B",
  "OUT C",
  "IN- C",
  "IN+ C",
  "V-",
  "IN+ D",
  "IN- D",
  "OUT D",
] as const;
const LM741_PINS = ["OFFSET N1", "IN-", "IN+", "V-", "OFFSET N2", "OUT", "V+", "NC"] as const;

const opampChip = (
  model: Exclude<OpAmpModel, "ideal">,
  label: string,
  names: readonly string[],
  sections: string[],
) => {
  const geometry = dipGeometry(names.length);
  return {
    type: `opamp-${model.toLowerCase()}`,
    label,
    group: "ics",
    width: geometry.width,
    height: geometry.height,
    pins: dipPins(names),
    svg: () => dipSvg(names.length, model),
    elements: (id, _p, n) =>
      sections.map((s) => {
        const pin = (base: string) => n(s ? `${base} ${s}` : base);
        return opamp(
          s ? `${id}.${s}` : id,
          { plus: pin("IN+"), minus: pin("IN-"), out: pin("OUT"), vPos: n("V+"), vNeg: n("V-") },
          OPAMPS[model],
        );
      }),
  } satisfies AnalogPartDef;
};

const idealOpamp: AnalogPartDef = {
  type: "opamp-ideal",
  label: "Op-amp (ideal)",
  group: "ics",
  width: 60,
  height: 50,
  pins: [
    { name: "IN-", x: 0, y: 15 },
    { name: "IN+", x: 0, y: 35 },
    { name: "OUT", x: 60, y: 25 },
    { name: "V+", x: 30, y: 0 },
    { name: "V-", x: 30, y: 50 },
  ],
  svg: () => opampSymbolSvg("ideal"),
  elements: (id, _p, n) => [
    opamp(
      id,
      { plus: n("IN+"), minus: n("IN-"), out: n("OUT"), vPos: n("V+"), vNeg: n("V-") },
      OPAMPS.ideal,
    ),
  ],
};

const optoPart = (model: OptocouplerModel, names: readonly string[]): AnalogPartDef => {
  const geometry = dipGeometry(names.length);
  return {
    type: `opto-${model.toLowerCase()}`,
    label: `${model} optocoupler`,
    group: "ics",
    width: geometry.width,
    height: geometry.height,
    pins: dipPins(names),
    svg: () => dipSvg(names.length, model),
    elements: (id, _p, n) => [
      optocoupler(
        id,
        { anode: n("A"), cathode: n("K"), collector: n("C"), emitter: n("E") },
        OPTOCOUPLERS[model],
      ),
    ],
  };
};

/** TO-220 pinouts, pin 1 at the left: 78xx IN-GND-OUT, 79xx GND-IN-OUT, LM317 ADJ-OUT-IN. */
const REGULATOR_LOOK: Record<RegulatorModel, [string, readonly string[], string]> = {
  "7805": ["7805 regulator (5 V)", ["IN", "GND", "OUT"], "GND"],
  "7812": ["7812 regulator (12 V)", ["IN", "GND", "OUT"], "GND"],
  "7905": ["7905 regulator (−5 V)", ["GND", "IN", "OUT"], "GND"],
  LM317: ["LM317 adjustable regulator", ["ADJ", "OUT", "IN"], "ADJ"],
};

const regulatorPart = (model: RegulatorModel): AnalogPartDef => {
  const [label, names, ref] = REGULATOR_LOOK[model];
  return {
    type: `regulator-${model.toLowerCase()}`,
    label,
    group: "power",
    width: 40,
    height: 74,
    pins: to220Pins(names),
    svg: () => to220Svg(model, names),
    elements: (id, _p, n) => [
      regulator(id, { input: n("IN"), ref: n(ref), output: n("OUT") }, REGULATORS[model]),
    ],
  };
};

const batteryPart = (
  model: BatteryModel,
  label: string,
  size: [number, number],
  pins: AnalogPinDef[],
  svg: () => string,
): AnalogPartDef => ({
  type: `battery-${model.toLowerCase()}`,
  label,
  group: "power",
  width: size[0],
  height: size[1],
  pins,
  svg,
  elements: (id, _p, n) => [battery(id, n("+"), n("-"), BATTERIES[model])],
});

const benchPins = (a: string, b: string): AnalogPinDef[] => [
  { name: a, x: 35, y: 64 },
  { name: b, x: 65, y: 64 },
];

const powerSupply: AnalogPartDef = {
  type: "power-supply",
  label: "Adjustable power supply",
  group: "power",
  width: 100,
  height: 64,
  pins: benchPins("+", "-"),
  defaults: { voltage: 5 },
  presets: { voltage: { unit: "V", values: [1.5, 3.3, 5, 9, 12, 15] } },
  svg: (p) =>
    benchSvg(text(38, 25, `${num(p.voltage, 5).toFixed(2)} V`, 11, "#5df08a"), "#d33", "#222", [
      "+",
      "−",
    ]),
  // 1 mΩ output resistance so two supplies in parallel are solvable.
  elements: (id, p, n) => [vsource(id, n("+"), n("-"), num(p.voltage, 5), 1e-3)],
};

const SHAPES = new Set(["sine", "square", "triangle"]);

const signalGenerator: AnalogPartDef = {
  type: "signal-generator",
  label: "Signal generator",
  group: "power",
  width: 100,
  height: 64,
  pins: benchPins("OUT", "GND"),
  defaults: { shape: "sine", frequency: 1000, amplitude: 1, offset: 0 },
  presets: {
    shape: { unit: "", values: ["sine", "square", "triangle"] },
    frequency: { unit: "Hz", values: [1, 10, 100, 1000, 10e3] },
    amplitude: { unit: "V", values: [0.5, 1, 2.5, 5] },
    offset: { unit: "V", values: [0, 1, 2.5] },
  },
  svg: (p) =>
    benchSvg(waveTrace(SHAPES.has(String(p.shape)) ? String(p.shape) : "sine"), "#d33", "#222", [
      "OUT",
      "GND",
    ]),
  // 50 Ω output, as on bench function generators.
  elements: (id, p, n) => {
    const shape = (SHAPES.has(String(p.shape)) ? p.shape : "sine") as WaveformOptions["shape"];
    const signal = waveform({
      shape,
      frequency: num(p.frequency, 1000),
      amplitude: num(p.amplitude, 1),
      offset: num(p.offset, 0),
    });
    return [vsource(id, n("OUT"), n("GND"), signal, 50)];
  },
};

/** Input resistance of a digital voltmeter, Ω. */
export const VOLTMETER_OHMS = 10e6;
/** Shunt and lead resistance of an ammeter on its amps range, Ω. */
const AMMETER_OHMS = 0.01;

const meterPart = (
  meter: "V" | "A",
  type: string,
  label: string,
  keywords: string,
  accent: string,
  elements: AnalogPartDef["elements"],
): AnalogPartDef => ({
  type,
  label,
  keywords,
  group: "power",
  width: 80,
  height: 120,
  pins: [
    { name: meter, x: 25, y: 120 },
    { name: "COM", x: 55, y: 120 },
  ],
  meter,
  svg: (p) => meterSvg(meterText(p.reading, meter), meter, accent),
  elements,
});

/** A bare photodiode: its light current flows out of the anode, so it is used in reverse bias. */
const photodiode: AnalogPartDef = {
  type: "photodiode",
  label: "Photodiode",
  keywords: "light lux bpw34 pin",
  group: "semiconductors",
  width: 40,
  height: 40,
  pins: [
    { name: "A", x: 10, y: 40 },
    { name: "K", x: 30, y: 40 },
  ],
  defaults: { lux: 300 },
  svg: photodiodeSvg,
  elements: (id, p, n) => [
    diode(id, n("A"), n("K"), PHOTODIODE),
    isource(`${id}:light`, n("K"), n("A"), Math.max(0, num(p.lux, 300)) * PHOTODIODE_AMPS_PER_LUX),
  ],
};

export const ANALOG_PARTS: readonly AnalogPartDef[] = [
  resistorPart,
  ceramicPart,
  electrolyticPart,
  inductorPart,
  diodePart("generic", "diode"),
  diodePart("1N4007", "diode-1n4007"),
  diodePart("1N4148", "diode-1n4148"),
  diodePart("1N5817", "diode-1n5817"),
  diodePart("1N5819", "diode-1n5819"),
  diodePart("1N4733", "zener-1n4733"),
  bjtPart("2N2222"),
  bjtPart("2N3055"),
  bjtPart("2N3906"),
  bjtPart("BC547"),
  bjtPart("BC557"),
  mosfetPart("2N7000"),
  mosfetPart("IRF540"),
  mosfetPart("IRF9540"),
  mosfetPart("FQP27P06"),
  idealOpamp,
  opampChip("LM324", "LM324 quad op-amp", QUAD, ["A", "B", "C", "D"]),
  opampChip("LM358", "LM358 dual op-amp", DUAL, ["A", "B"]),
  opampChip("LM741", "LM741 op-amp", LM741_PINS, [""]),
  opampChip("TL072", "TL072 dual op-amp", DUAL, ["A", "B"]),
  optoPart("4N25", ["A", "K", "NC", "E", "C", "B"]),
  optoPart("PC817", ["A", "K", "E", "C"]),
  regulatorPart("7805"),
  regulatorPart("7812"),
  regulatorPart("7905"),
  regulatorPart("LM317"),
  batteryPart(
    "9V",
    "9 V battery",
    [46, 80],
    [
      { name: "+", x: 14, y: 0 },
      { name: "-", x: 32, y: 0 },
    ],
    battery9vSvg,
  ),
  batteryPart(
    "AA",
    "AA battery",
    [90, 26],
    [
      { name: "-", x: 0, y: 13 },
      { name: "+", x: 90, y: 13 },
    ],
    batteryAaSvg,
  ),
  batteryPart(
    "CR2032",
    "CR2032 coin cell",
    [44, 50],
    [
      { name: "+", x: 14, y: 50 },
      { name: "-", x: 30, y: 50 },
    ],
    coinCellSvg,
  ),
  powerSupply,
  signalGenerator,
  meterPart(
    "V",
    "voltmeter",
    "Voltmeter",
    "multimeter meter measure volts",
    "#e0a21b",
    (id, _p, n) => [resistor(id, n("V"), n("COM"), VOLTMETER_OHMS)],
  ),
  // A 0 V source, whose current the solver finds directly; its + is COM, so that current into A
  // reads positive.
  meterPart(
    "A",
    "ammeter",
    "Ammeter",
    "multimeter meter measure amps current",
    "#2f8fd6",
    (id, _p, n) => [vsource(id, n("COM"), n("A"), 0, AMMETER_OHMS)],
  ),
  photodiode,
];

const BY_TYPE = new Map(ANALOG_PARTS.map((p) => [p.type, p]));

export const analogPart = (type: string): AnalogPartDef | undefined => BY_TYPE.get(type);
