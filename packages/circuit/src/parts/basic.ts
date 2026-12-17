import type { PartDef } from "./types";

const num = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;

export const led: PartDef = {
  type: "led",
  element: "wokwi-led",
  label: "LED",
  group: "output",
  width: 40,
  height: 50,
  pins: [
    { name: "A", kind: "passive", x: 25, y: 42 },
    { name: "C", kind: "passive", x: 15, y: 42 },
  ],
  behaviors: [{ kind: "diode", anode: "A", cathode: "C" }],
  defaults: { color: "red" },
};

export const resistor: PartDef = {
  type: "resistor",
  element: "wokwi-resistor",
  label: "Resistor",
  group: "output",
  width: 59.13,
  height: 11.34,
  pins: [
    { name: "1", kind: "passive", x: 0, y: 5.65 },
    { name: "2", kind: "passive", x: 58.8, y: 5.65 },
  ],
  behaviors: [{ kind: "link", a: "1", b: "2", ohms: (p) => num(p.props.resistance, 220) }],
  defaults: { resistance: 220 },
};

/** Four legs: 1.l–1.r are always joined, 2.l–2.r are always joined; pressing joins 1 to 2. */
export const pushbutton: PartDef = {
  type: "pushbutton",
  element: "wokwi-pushbutton",
  label: "Push button",
  group: "input",
  width: 67.28,
  height: 45.35,
  pins: [
    { name: "1.l", kind: "passive", x: 0, y: 13 },
    { name: "2.l", kind: "passive", x: 0, y: 32 },
    { name: "1.r", kind: "passive", x: 67, y: 13 },
    { name: "2.r", kind: "passive", x: 67, y: 32 },
  ],
  behaviors: [
    { kind: "link", a: "1.l", b: "1.r" },
    { kind: "link", a: "2.l", b: "2.r" },
    { kind: "link", a: "1.l", b: "2.l", closed: (p) => p.props.pressed === true },
  ],
  defaults: { color: "red", pressed: false },
};

/** Three pins; the middle one (2) connects to 1 or 3 depending on `position` (0 or 1). */
export const slideSwitch: PartDef = {
  type: "slide-switch",
  element: "wokwi-slide-switch",
  label: "Slide switch",
  group: "input",
  width: 32.13,
  height: 34.89,
  pins: [
    { name: "1", kind: "passive", x: 6.5, y: 34 },
    { name: "2", kind: "passive", x: 16, y: 34 },
    { name: "3", kind: "passive", x: 25.5, y: 34 },
  ],
  behaviors: [
    { kind: "link", a: "2", b: "1", closed: (p) => num(p.props.position, 0) === 0 },
    { kind: "link", a: "2", b: "3", closed: (p) => num(p.props.position, 0) === 1 },
  ],
  defaults: { position: 0 },
};

export const potentiometer: PartDef = {
  type: "potentiometer",
  element: "wokwi-potentiometer",
  label: "Potentiometer",
  group: "input",
  width: 75.59,
  height: 75.59,
  pins: [
    { name: "GND", kind: "ground", x: 29, y: 68.5 },
    { name: "SIG", kind: "analog", x: 39, y: 68.5 },
    { name: "VCC", kind: "power", x: 49, y: 68.5 },
  ],
  // `value` is the knob position, 0–1023 as in the wokwi element.
  behaviors: [
    {
      kind: "divider",
      low: "GND",
      high: "VCC",
      out: "SIG",
      ratio: (p) => num(p.props.value, 0) / 1023,
    },
  ],
  defaults: { value: 0 },
};

/**
 * Photoresistor module (LDR in a divider with a 10 kΩ resistor). More light → higher AO.
 * shortcut: uses a typical GL5528 curve (R = 50 kΩ·lux^-0.7); fine for lessons, not calibrated.
 */
export const photoresistor: PartDef = {
  type: "photoresistor",
  element: "wokwi-photoresistor-sensor",
  label: "Photoresistor",
  group: "sensors",
  width: 173.67,
  height: 61.48,
  pins: [
    { name: "VCC", kind: "power", x: 172, y: 16 },
    { name: "GND", kind: "ground", x: 172, y: 26 },
    { name: "DO", kind: "digital", x: 172, y: 35.8 },
    { name: "AO", kind: "analog", x: 172, y: 45.5 },
  ],
  behaviors: [
    {
      kind: "divider",
      low: "GND",
      high: "VCC",
      out: "AO",
      ratio: (p) => ldrRatio(num(p.props.lux, 500)),
    },
  ],
  defaults: { lux: 500 },
};

export function ldrOhms(lux: number): number {
  return 50_000 * Math.max(lux, 0.1) ** -0.7;
}

export function ldrRatio(lux: number): number {
  const fixed = 10_000;
  return fixed / (fixed + ldrOhms(lux));
}

export const buzzer: PartDef = {
  type: "buzzer",
  element: "wokwi-buzzer",
  label: "Buzzer",
  group: "output",
  width: 64.25,
  height: 75.59,
  pins: [
    { name: "1", kind: "ground", x: 27, y: 84 },
    { name: "2", kind: "passive", x: 37, y: 84 },
  ],
  behaviors: [{ kind: "load", signal: "2", ground: "1" }],
};

export const servo: PartDef = {
  type: "servo",
  element: "wokwi-servo",
  label: "Servo",
  group: "motors",
  width: 170.08,
  height: 119.55,
  pins: [
    { name: "GND", kind: "ground", x: 0, y: 50 },
    { name: "V+", kind: "power", x: 0, y: 59.5 },
    { name: "PWM", kind: "digital", x: 0, y: 69 },
  ],
  behaviors: [{ kind: "load", signal: "PWM", ground: "GND" }],
  // The signal is also measured in sim-core, for the 3D world and for a PCA9685 output on PWM.
  model: "servo",
};

/** Common-cathode RGB LED: each colour is its own diode into COM. */
export const rgbLed: PartDef = {
  type: "rgb-led",
  element: "wokwi-rgb-led",
  label: "RGB LED",
  group: "output",
  width: 42.13,
  height: 72.58,
  pins: [
    { name: "R", kind: "passive", x: 8.5, y: 44 },
    { name: "COM", kind: "passive", x: 18, y: 54 },
    { name: "G", kind: "passive", x: 26.4, y: 44 },
    { name: "B", kind: "passive", x: 35.7, y: 44 },
  ],
  behaviors: [
    { kind: "diode", anode: "R", cathode: "COM", channel: "red" },
    { kind: "diode", anode: "G", cathode: "COM", channel: "green" },
    { kind: "diode", anode: "B", cathode: "COM", channel: "blue" },
  ],
};
