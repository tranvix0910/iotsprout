import type { PartDef } from "../types";

// Pin positions and sizes measured in Chrome from @wokwi/elements 1.9.2 (el.pinInfo and the
// element's main <svg>, mm converted to CSS px at 96 dpi).

/** Ten separate LEDs in one package: segment n lights when An is higher than Cn. */
export const ledBarGraph: PartDef = {
  type: "led-bar-graph",
  element: "wokwi-led-bar-graph",
  label: "LED bar graph (10)",
  group: "output",
  width: 38.17,
  height: 96.38,
  pins: [
    { name: "A1", kind: "passive", x: 4.8, y: 4.8 },
    { name: "A2", kind: "passive", x: 4.8, y: 14.4 },
    { name: "A3", kind: "passive", x: 4.8, y: 24 },
    { name: "A4", kind: "passive", x: 4.8, y: 33.6 },
    { name: "A5", kind: "passive", x: 4.8, y: 43.21 },
    { name: "A6", kind: "passive", x: 4.8, y: 52.81 },
    { name: "A7", kind: "passive", x: 4.8, y: 62.41 },
    { name: "A8", kind: "passive", x: 4.8, y: 72.01 },
    { name: "A9", kind: "passive", x: 4.8, y: 81.61 },
    { name: "A10", kind: "passive", x: 4.8, y: 91.21 },
    { name: "C1", kind: "passive", x: 33.38, y: 4.8 },
    { name: "C2", kind: "passive", x: 33.38, y: 14.4 },
    { name: "C3", kind: "passive", x: 33.38, y: 24 },
    { name: "C4", kind: "passive", x: 33.38, y: 33.6 },
    { name: "C5", kind: "passive", x: 33.38, y: 43.21 },
    { name: "C6", kind: "passive", x: 33.38, y: 52.81 },
    { name: "C7", kind: "passive", x: 33.38, y: 62.41 },
    { name: "C8", kind: "passive", x: 33.38, y: 72.01 },
    { name: "C9", kind: "passive", x: 33.38, y: 81.61 },
    { name: "C10", kind: "passive", x: 33.38, y: 91.21 },
  ],
  behaviors: [
    { kind: "diode", anode: "A1", cathode: "C1", channel: "1" },
    { kind: "diode", anode: "A2", cathode: "C2", channel: "2" },
    { kind: "diode", anode: "A3", cathode: "C3", channel: "3" },
    { kind: "diode", anode: "A4", cathode: "C4", channel: "4" },
    { kind: "diode", anode: "A5", cathode: "C5", channel: "5" },
    { kind: "diode", anode: "A6", cathode: "C6", channel: "6" },
    { kind: "diode", anode: "A7", cathode: "C7", channel: "7" },
    { kind: "diode", anode: "A8", cathode: "C8", channel: "8" },
    { kind: "diode", anode: "A9", cathode: "C9", channel: "9" },
    { kind: "diode", anode: "A10", cathode: "C10", channel: "10" },
  ],
  defaults: { color: "red" },
};

/** Ring of 16 WS2812 pixels on one data line. */
export const ledRing: PartDef = {
  type: "led-ring",
  element: "wokwi-led-ring",
  label: "NeoPixel ring (16)",
  group: "output",
  width: 141.6,
  height: 152.94,
  pins: [
    { name: "GND", kind: "ground", x: 56.41, y: 152.96 },
    { name: "VCC", kind: "power", x: 66.01, y: 152.96 },
    { name: "DIN", kind: "digital", x: 75.61, y: 152.96 },
    { name: "DOUT", kind: "digital", x: 85.21, y: 152.96 },
  ],
  behaviors: [],
  defaults: { pixels: 16 },
  model: "ws2812",
};

/** KEMET KS2E-M-DC5 double-pole relay. Current through COIL1→COIL2 energizes the coil (reported as
 * `active`); the model then sets `energized`, which moves P1/P2 from NC to NO. */
export const relay: PartDef = {
  type: "relay",
  element: "wokwi-ks2e-m-dc5",
  label: "Relay (DPDT, 5V coil)",
  group: "output",
  width: 79.37,
  height: 37.8,
  pins: [
    { name: "NO2", kind: "passive", x: 5.5, y: 5.1 },
    { name: "NC2", kind: "passive", x: 25, y: 5.1 },
    { name: "P2", kind: "passive", x: 45, y: 5.1 },
    { name: "COIL2", kind: "ground", x: 74, y: 5.1 },
    { name: "NO1", kind: "passive", x: 5.5, y: 32.7 },
    { name: "NC1", kind: "passive", x: 25, y: 32.7 },
    { name: "P1", kind: "passive", x: 45, y: 32.7 },
    { name: "COIL1", kind: "passive", x: 74, y: 32.7 },
  ],
  behaviors: [
    { kind: "load", signal: "COIL1", ground: "COIL2" },
    { kind: "link", a: "P1", b: "NC1", closed: (p) => p.props.energized !== true },
    { kind: "link", a: "P1", b: "NO1", closed: (p) => p.props.energized === true },
    { kind: "link", a: "P2", b: "NC2", closed: (p) => p.props.energized !== true },
    { kind: "link", a: "P2", b: "NO2", closed: (p) => p.props.energized === true },
  ],
  defaults: { energized: false },
  model: "relay",
};
