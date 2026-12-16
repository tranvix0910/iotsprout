import type { Part } from "../../schema";
import type { PartDef } from "../types";
import { num } from "./util";

/** Element axis value (-1…1) to divider ratio (0…1). */
const axis = (v: unknown) => (Math.min(1, Math.max(-1, num(v, 0))) + 1) / 2;
const dipOn = (p: Part, n: number) => (num(p.props.bits, 0) & (1 << (n - 1))) !== 0;
const keyDown = (p: Part, label: string) => String(p.props.pressed ?? "").includes(label);

// Pin positions and sizes measured in Chrome from @wokwi/elements 1.9.2 (el.pinInfo and the
// element's main <svg>, mm converted to CSS px at 96 dpi).

/** Small 6 mm tactile button; legs work like the big push button. */
export const pushbutton6mm: PartDef = {
  type: "pushbutton-6mm",
  element: "wokwi-pushbutton-6mm",
  label: "Push button (6 mm)",
  group: "input",
  width: 28.02,
  height: 22.68,
  pins: [
    { name: "1.l", kind: "passive", x: 0, y: 2.2 },
    { name: "2.l", kind: "passive", x: 0, y: 21 },
    { name: "1.r", kind: "passive", x: 28, y: 2.2 },
    { name: "2.r", kind: "passive", x: 28, y: 21 },
  ],
  behaviors: [
    { kind: "link", a: "1.l", b: "1.r" },
    { kind: "link", a: "2.l", b: "2.r" },
    { kind: "link", a: "1.l", b: "2.l", closed: (p) => p.props.pressed === true },
  ],
  defaults: { color: "red", pressed: false },
};

/** Eight on/off switches; switch n joins na to nb. `bits` holds the states, bit n-1 = switch n. */
export const dipSwitch8: PartDef = {
  type: "dip-switch-8",
  element: "wokwi-dip-switch-8",
  label: "DIP switch (8)",
  group: "input",
  width: 82.87,
  height: 55.35,
  pins: [
    { name: "1a", kind: "passive", x: 8.1, y: 51.3 },
    { name: "2a", kind: "passive", x: 17.7, y: 51.3 },
    { name: "3a", kind: "passive", x: 27.3, y: 51.3 },
    { name: "4a", kind: "passive", x: 36.9, y: 51.3 },
    { name: "5a", kind: "passive", x: 46.5, y: 51.3 },
    { name: "6a", kind: "passive", x: 56.1, y: 51.3 },
    { name: "7a", kind: "passive", x: 65.7, y: 51.3 },
    { name: "8a", kind: "passive", x: 75.3, y: 51.3 },
    { name: "8b", kind: "passive", x: 75.3, y: 3 },
    { name: "7b", kind: "passive", x: 65.7, y: 3 },
    { name: "6b", kind: "passive", x: 56.1, y: 3 },
    { name: "5b", kind: "passive", x: 46.5, y: 3 },
    { name: "4b", kind: "passive", x: 36.9, y: 3 },
    { name: "3b", kind: "passive", x: 27.3, y: 3 },
    { name: "2b", kind: "passive", x: 17.7, y: 3 },
    { name: "1b", kind: "passive", x: 8.1, y: 3 },
  ],
  behaviors: [
    { kind: "link", a: "1a", b: "1b", closed: (p) => dipOn(p, 1) },
    { kind: "link", a: "2a", b: "2b", closed: (p) => dipOn(p, 2) },
    { kind: "link", a: "3a", b: "3b", closed: (p) => dipOn(p, 3) },
    { kind: "link", a: "4a", b: "4b", closed: (p) => dipOn(p, 4) },
    { kind: "link", a: "5a", b: "5b", closed: (p) => dipOn(p, 5) },
    { kind: "link", a: "6a", b: "6b", closed: (p) => dipOn(p, 6) },
    { kind: "link", a: "7a", b: "7b", closed: (p) => dipOn(p, 7) },
    { kind: "link", a: "8a", b: "8b", closed: (p) => dipOn(p, 8) },
  ],
  defaults: { bits: 0 },
};

/** Linear potentiometer; `value` (0–max) sets SIG between GND and VCC like the rotary one. */
export const slidePotentiometer: PartDef = {
  type: "slide-potentiometer",
  element: "wokwi-slide-potentiometer",
  label: "Slide potentiometer",
  group: "input",
  width: 207.87,
  height: 109.61,
  pins: [
    { name: "VCC", kind: "power", x: 1, y: 43 },
    { name: "SIG", kind: "analog", x: 1, y: 63 },
    { name: "GND", kind: "ground", x: 207, y: 43 },
  ],
  behaviors: [
    {
      kind: "divider",
      low: "GND",
      high: "VCC",
      out: "SIG",
      ratio: (p) => num(p.props.value, 0) / num(p.props.max, 1023),
    },
  ],
  defaults: { value: 0, max: 1023, travelLength: 30 },
};

/** Two-axis joystick. `x` and `y` run from -1 to 1 as in the element: VERT reads 1023 at y=1 (up),
 * HORZ reads 0 at x=-1 (right) and 1023 at x=1 (left); both rest at VCC/2. Pressing joins SEL to GND. */
export const analogJoystick: PartDef = {
  type: "analog-joystick",
  element: "wokwi-analog-joystick",
  label: "Analog joystick",
  group: "input",
  width: 102.8,
  height: 120.19,
  pins: [
    { name: "VCC", kind: "power", x: 33, y: 115.8 },
    { name: "VERT", kind: "analog", x: 42.6, y: 115.8 },
    { name: "HORZ", kind: "analog", x: 52.2, y: 115.8 },
    { name: "SEL", kind: "digital", x: 61.8, y: 115.8 },
    { name: "GND", kind: "ground", x: 71.4, y: 115.8 },
  ],
  behaviors: [
    { kind: "divider", low: "GND", high: "VCC", out: "VERT", ratio: (p) => axis(p.props.y) },
    { kind: "divider", low: "GND", high: "VCC", out: "HORZ", ratio: (p) => axis(p.props.x) },
    { kind: "link", a: "SEL", b: "GND", closed: (p) => p.props.pressed === true },
  ],
  defaults: { x: 0, y: 0, pressed: false },
};

/** Rotary encoder with push button. CLK and DT pulse LOW per step (20 per turn), so the model drives
 * them; pressing joins SW to GND. */
export const rotaryEncoder: PartDef = {
  type: "rotary-encoder",
  element: "wokwi-ky-040",
  label: "Rotary encoder (KY-040)",
  group: "input",
  width: 116.47,
  height: 70.41,
  pins: [
    { name: "CLK", kind: "digital", x: 116, y: 7.9 },
    { name: "DT", kind: "digital", x: 116, y: 17.4 },
    { name: "SW", kind: "digital", x: 116, y: 27 },
    { name: "VCC", kind: "power", x: 116, y: 36.3 },
    { name: "GND", kind: "ground", x: 116, y: 45.5 },
  ],
  behaviors: [{ kind: "link", a: "SW", b: "GND", closed: (p) => p.props.pressed === true }],
  defaults: { pressed: false },
  model: "rotary-encoder",
};

/** Membrane keypad: pressing a key joins its row pin to its column pin. `pressed` lists the
 * labels of the keys held down (e.g. "5" or "1#"). Labels follow the element's default layout.
 * Height includes the ribbon connector (connector=true), so the pins sit on the part. */
export const keypad4x4: PartDef = {
  type: "membrane-keypad",
  element: "wokwi-membrane-keypad",
  label: "Keypad 4x4",
  group: "input",
  width: 265.84,
  height: 343.94,
  pins: [
    { name: "R1", kind: "digital", x: 100, y: 338 },
    { name: "R2", kind: "digital", x: 110, y: 338 },
    { name: "R3", kind: "digital", x: 119.5, y: 338 },
    { name: "R4", kind: "digital", x: 129, y: 338 },
    { name: "C1", kind: "digital", x: 138.5, y: 338 },
    { name: "C2", kind: "digital", x: 148, y: 338 },
    { name: "C3", kind: "digital", x: 157.75, y: 338 },
    { name: "C4", kind: "digital", x: 167.5, y: 338 },
  ],
  behaviors: [
    { kind: "link", a: "R1", b: "C1", closed: (p) => keyDown(p, "1") },
    { kind: "link", a: "R1", b: "C2", closed: (p) => keyDown(p, "2") },
    { kind: "link", a: "R1", b: "C3", closed: (p) => keyDown(p, "3") },
    { kind: "link", a: "R1", b: "C4", closed: (p) => keyDown(p, "A") },
    { kind: "link", a: "R2", b: "C1", closed: (p) => keyDown(p, "4") },
    { kind: "link", a: "R2", b: "C2", closed: (p) => keyDown(p, "5") },
    { kind: "link", a: "R2", b: "C3", closed: (p) => keyDown(p, "6") },
    { kind: "link", a: "R2", b: "C4", closed: (p) => keyDown(p, "B") },
    { kind: "link", a: "R3", b: "C1", closed: (p) => keyDown(p, "7") },
    { kind: "link", a: "R3", b: "C2", closed: (p) => keyDown(p, "8") },
    { kind: "link", a: "R3", b: "C3", closed: (p) => keyDown(p, "9") },
    { kind: "link", a: "R3", b: "C4", closed: (p) => keyDown(p, "C") },
    { kind: "link", a: "R4", b: "C1", closed: (p) => keyDown(p, "*") },
    { kind: "link", a: "R4", b: "C2", closed: (p) => keyDown(p, "0") },
    { kind: "link", a: "R4", b: "C3", closed: (p) => keyDown(p, "#") },
    { kind: "link", a: "R4", b: "C4", closed: (p) => keyDown(p, "D") },
  ],
  defaults: { columns: "4", connector: true, pressed: "" },
  // The resolver links let checks and the grader see the contacts; in the simulator the
  // model drives them, because a keypad scan changes pin modes faster than the page resolves.
  model: "membrane-keypad",
};

/** Membrane keypad: pressing a key joins its row pin to its column pin. `pressed` lists the
 * labels of the keys held down (e.g. "5" or "1#"). Labels follow the element's default layout.
 * Height includes the ribbon connector (connector=true), so the pins sit on the part. */
export const keypad4x3: PartDef = {
  type: "membrane-keypad-4x3",
  element: "wokwi-membrane-keypad",
  label: "Keypad 4x3",
  group: "input",
  width: 209.14,
  height: 343.94,
  pins: [
    { name: "R1", kind: "digital", x: 76.5, y: 338 },
    { name: "R2", kind: "digital", x: 86, y: 338 },
    { name: "R3", kind: "digital", x: 95.75, y: 338 },
    { name: "R4", kind: "digital", x: 105.25, y: 338 },
    { name: "C1", kind: "digital", x: 115, y: 338 },
    { name: "C2", kind: "digital", x: 124.5, y: 338 },
    { name: "C3", kind: "digital", x: 134, y: 338 },
  ],
  behaviors: [
    { kind: "link", a: "R1", b: "C1", closed: (p) => keyDown(p, "1") },
    { kind: "link", a: "R1", b: "C2", closed: (p) => keyDown(p, "2") },
    { kind: "link", a: "R1", b: "C3", closed: (p) => keyDown(p, "3") },
    { kind: "link", a: "R2", b: "C1", closed: (p) => keyDown(p, "4") },
    { kind: "link", a: "R2", b: "C2", closed: (p) => keyDown(p, "5") },
    { kind: "link", a: "R2", b: "C3", closed: (p) => keyDown(p, "6") },
    { kind: "link", a: "R3", b: "C1", closed: (p) => keyDown(p, "7") },
    { kind: "link", a: "R3", b: "C2", closed: (p) => keyDown(p, "8") },
    { kind: "link", a: "R3", b: "C3", closed: (p) => keyDown(p, "9") },
    { kind: "link", a: "R4", b: "C1", closed: (p) => keyDown(p, "*") },
    { kind: "link", a: "R4", b: "C2", closed: (p) => keyDown(p, "0") },
    { kind: "link", a: "R4", b: "C3", closed: (p) => keyDown(p, "#") },
  ],
  defaults: { columns: "3", connector: true, pressed: "" },
  // The resolver links let checks and the grader see the contacts; in the simulator the
  // model drives them, because a keypad scan changes pin modes faster than the page resolves.
  model: "membrane-keypad",
};

/** Old-style phone dial: DIAL goes LOW while dialing and PULSE gives one pulse per digit step. */
export const rotaryDialer: PartDef = {
  type: "rotary-dialer",
  element: "wokwi-rotary-dialer",
  label: "Rotary phone dialer",
  group: "input",
  width: 266,
  height: 286,
  pins: [
    { name: "GND", kind: "ground", x: 122, y: 286 },
    { name: "DIAL", kind: "digital", x: 131.6, y: 286 },
    { name: "PULSE", kind: "digital", x: 141.2, y: 286 },
  ],
  behaviors: [],
  model: "rotary-dialer",
};
