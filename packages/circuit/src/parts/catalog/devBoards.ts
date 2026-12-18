import { headerSimPin, unoSupply } from "../arduinoUno";
import type { BoardDef, PartDef, PinDef } from "../types";
import { FONT } from "./art";

/*
 * Boards @wokwi/elements 1.9.2 does not draw: Arduino Micro, Arduino Pro Mini, ESP32-S3-DevKitC-1
 * and ESP32-C3-DevKitM-1. Header order comes from each board's official pinout (sources below);
 * pins sit on the canvas's 10 px grid, one 0.1" pitch, so the boards plug into a breadboard.
 * The drawings are original. Each pin's pad is centred on the pin (`data-pad`), and `#led` is the
 * on-board LED, coloured by its `data-on` / `data-off` (see apps/web boardElements.ts).
 */

type Side = [name: string, label?: string][];

/** Pins down the left (x = 10) and right (x = width − 10) edges, from `top` at 10 px pitch. */
function rows(
  left: Side,
  right: Side,
  width: number,
  top: number,
  kind: (n: string) => PinDef["kind"],
) {
  const col = (side: Side, x: number) =>
    side.map(([name], i) => ({ name, kind: kind(name), x, y: top + i * 10 }));
  return [...col(left, 10), ...col(right, width - 10)];
}

const labelsOf = (...sides: Side[]) =>
  Object.fromEntries(
    sides.flat().map(([name, label]) => [name, label ?? name.replace(/\.\d+$/, "")]),
  );

interface Drawing {
  width: number;
  height: number;
  pins: PinDef[];
  labels: Record<string, string>;
  pcb: string;
  /** Board art under the pads: connectors, chips, buttons. */
  art: string;
  name: [x: number, y: number, text: string];
  led: [x: number, y: number, on: string];
}

function draw(d: Drawing): string {
  const pads = d.pins
    .map((p) => {
      const label = d.labels[p.name] ?? p.name;
      const edge = p.x <= 10 ? "left" : p.x >= d.width - 10 ? "right" : "inner";
      const text =
        edge === "inner"
          ? `<text x="${p.x}" y="${p.y + 6}" font-size="4.5" fill="#fff" ${FONT} text-anchor="start" dominant-baseline="central" transform="rotate(90 ${p.x} ${p.y + 6})">${label}</text>`
          : `<text x="${edge === "left" ? p.x + 6 : p.x - 6}" y="${p.y + 1.7}" font-size="5" fill="#fff" ${FONT} text-anchor="${edge === "left" ? "start" : "end"}">${label}</text>`;
      return (
        `<rect data-pad="${p.name}" x="${p.x - 3}" y="${p.y - 3}" width="6" height="6" rx="1" fill="#d4af37"/>` +
        `<circle cx="${p.x}" cy="${p.y}" r="1.3" fill="#3a2f12"/>` +
        text
      );
    })
    .join("");
  const [nx, ny, name] = d.name;
  const [lx, ly, on] = d.led;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${d.width}" height="${d.height}" viewBox="0 0 ${d.width} ${d.height}">` +
    `<rect x="0.5" y="0.5" width="${d.width - 1}" height="${d.height - 1}" rx="4" fill="${d.pcb}" stroke="#0b1320" stroke-opacity="0.4"/>` +
    d.art +
    `<text x="${nx}" y="${ny}" font-size="6" text-anchor="middle" transform="rotate(-90 ${nx} ${ny})" dominant-baseline="middle" ${FONT} fill="#fff">${name}</text>` +
    `<circle id="led" data-on="${on}" data-off="#3b2a00" cx="${lx}" cy="${ly}" r="2.5" fill="#3b2a00" stroke="#111"/>` +
    pads +
    `</svg>`
  );
}

const supply = (volts: Record<string, number>) => (pin: string) => volts[pin.replace(/\.\d+$/, "")];
const grounds = (pins: PinDef[]) => pins.filter((p) => p.kind === "ground").map((p) => p.name);

// --- Arduino Micro (ATmega32U4) --------------------------------------------------------------
// Header order from Arduino's pinout "A000053-full-pinout.pdf" (USB at the top, pin 1 at the
// top left). LED_BUILTIN is D13 (PC7).

const MICRO_LEFT: Side = [
  ["13", "D13"],
  ["3.3V", "3V3"],
  ["AREF"],
  ["A0"],
  ["A1"],
  ["A2"],
  ["A3"],
  ["A4"],
  ["A5"],
  ["NC.1"],
  ["NC.2"],
  ["5V"],
  ["RESET", "RST"],
  ["GND.1"],
  ["VIN"],
  ["14", "MISO"],
  ["15", "SCK"],
];
const MICRO_RIGHT: Side = [
  ["12", "D12"],
  ["11", "D11"],
  ["10", "D10"],
  ["9", "D9"],
  ["8", "D8"],
  ["7", "D7"],
  ["6", "D6"],
  ["5", "D5"],
  ["4", "D4"],
  ["3", "D3/SCL"],
  ["2", "D2/SDA"],
  ["GND.2"],
  ["RESET.2", "RST"],
  ["0", "D0/RX"],
  ["1", "D1/TX"],
  ["17", "SS"],
  ["16", "MOSI"],
];

const avrKind = (n: string): PinDef["kind"] =>
  n.startsWith("GND")
    ? "ground"
    : /^(5V|3\.3V|VIN|VCC|RAW)(\.\d+)?$/.test(n)
      ? "power"
      : /^A\d$/.test(n)
        ? "analog"
        : /^\d+$/.test(n)
          ? "digital"
          : "passive";

const MICRO_W = 80;
const MICRO_H = 220;
const MICRO_PINS = rows(MICRO_LEFT, MICRO_RIGHT, MICRO_W, 40, avrKind);

export const arduinoMicro: PartDef = {
  type: "arduino-micro",
  element: "iotsprout-arduino-micro",
  label: "Arduino Micro",
  keywords: "atmega32u4 32u4",
  group: "boards",
  width: MICRO_W,
  height: MICRO_H,
  pins: MICRO_PINS,
  behaviors: [],
  draw: () =>
    draw({
      width: MICRO_W,
      height: MICRO_H,
      pins: MICRO_PINS,
      labels: labelsOf(MICRO_LEFT, MICRO_RIGHT),
      pcb: "#0f6f80",
      art:
        `<rect x="27" y="2" width="26" height="22" rx="2" fill="#b8b8b8" stroke="#888"/>` +
        `<rect x="34" y="128" width="12" height="12" transform="rotate(45 40 134)" fill="#222"/>` +
        `<rect x="33" y="178" width="14" height="10" rx="2" fill="#ddd" stroke="#999"/>`,
      name: [40, 75, "MICRO"],
      led: [40, 168, "#ffb020"],
    }),
  board: {
    id: "arduino-micro",
    fqbn: "arduino:avr:micro",
    engine: "micro",
    // 0–17 (14–17 are MISO, SCK, MOSI, SS) and A0–A5; A6–A11 share D4, D6, D8–D10, D12.
    simPin: headerSimPin(18, 6),
    supply: unoSupply,
    internal: [
      ["GND.1", "GND.2"],
      ["RESET", "RESET.2"],
    ],
  },
};

// --- Arduino Pro Mini 5 V / 16 MHz (ATmega328P) ---------------------------------------------
// Header order from SparkFun's Arduino-Pro-Mini v14 schematic (JP6, JP7, the FTDI header JP1,
// and the A4/A5, A6/A7 breakouts JP2, JP3), drawn with the FTDI header at the top. The LED on
// D13 (SCK) is green. The FTDI header's CTS is tied to GND, its TXO/RXI to D1/D0.

const PRO_LEFT: Side = [
  ["1", "TXO"],
  ["0", "RXI"],
  ["RESET", "RST"],
  ["GND.1"],
  ["2"],
  ["3"],
  ["4"],
  ["5"],
  ["6"],
  ["7"],
  ["8"],
  ["9"],
];
const PRO_RIGHT: Side = [
  ["RAW"],
  ["GND.2"],
  ["RESET.2", "RST"],
  ["VCC"],
  ["A3"],
  ["A2"],
  ["A1"],
  ["A0"],
  ["13"],
  ["12"],
  ["11"],
  ["10"],
];
// FTDI header along the top edge, and the inboard A4–A7 pads, off the grid so they never plug
// into the breadboard holes under the board.
const PRO_INNER: Side = [
  ["GND.3", "GND"],
  ["GND.4", "CTS"],
  ["VCC.2", "VCC"],
  ["0.2", "RXI"],
  ["1.2", "TXO"],
  ["DTR"],
  ["A4"],
  ["A5"],
  ["A6"],
  ["A7"],
];

const PRO_W = 80;
const PRO_H = 180;
const PRO_PINS: PinDef[] = [
  ...rows(PRO_LEFT, PRO_RIGHT, PRO_W, 30, avrKind),
  ...PRO_INNER.slice(0, 6).map(([name], i) => ({
    name,
    kind: avrKind(name),
    x: 15 + i * 10,
    y: 8,
  })),
  ...PRO_INNER.slice(6).map(([name], i) => ({ name, kind: avrKind(name), x: 25 + i * 10, y: 155 })),
];

export const arduinoProMini: PartDef = {
  type: "arduino-pro-mini",
  element: "iotsprout-arduino-pro-mini",
  label: "Arduino Pro Mini (5 V, 16 MHz)",
  keywords: "atmega328p promini",
  group: "boards",
  width: PRO_W,
  height: PRO_H,
  pins: PRO_PINS,
  behaviors: [],
  draw: () =>
    draw({
      width: PRO_W,
      height: PRO_H,
      pins: PRO_PINS,
      labels: labelsOf(PRO_LEFT, PRO_RIGHT, PRO_INNER),
      pcb: "#1b4f9c",
      art:
        `<rect x="34" y="86" width="12" height="12" transform="rotate(45 40 92)" fill="#222"/>` +
        `<rect x="34" y="112" width="12" height="9" rx="1.5" fill="#ddd" stroke="#999"/>`,
      name: [40, 50, "PRO MINI"],
      led: [40, 132, "#4ade80"],
    }),
  board: {
    id: "arduino-pro-mini",
    fqbn: "arduino:avr:pro:cpu=16MHzatmega328",
    engine: "promini",
    simPin: headerSimPin(14, 8),
    // VCC is the 5 V rail; RAW feeds the regulator, so with USB-serial power it carries 5 V too.
    supply: supply({ VCC: 5, RAW: 5 }),
    internal: [
      ["GND.1", "GND.2", "GND.3", "GND.4"],
      ["RESET", "RESET.2"],
      ["VCC", "VCC.2"],
      ["0", "0.2"],
      ["1", "1.2"],
    ],
  },
};

// --- ESP32-S3-DevKitC-1 and ESP32-C3-DevKitM-1 -----------------------------------------------
// Header tables J1 and J3 from Espressif's user guides (esp-dev-kits, "ESP32-S3-DevKitC-1 v1.1"
// and "ESP32-C3-DevKitM-1"), pin 1 at the module end. Header pins are named by GPIO as printed
// ("4" is GPIO4); the simulator names GPIO n "Dn", as on the ESP32 DevKit V1.

const espKind =
  (adc: Set<number>) =>
  (n: string): PinDef["kind"] =>
    n.startsWith("GND")
      ? "ground"
      : /^(3V3|5V)(\.\d+)?$/.test(n)
        ? "power"
        : n === "RST"
          ? "passive"
          : adc.has(Number(n))
            ? "analog"
            : "digital";

const espSimPin =
  (count: number, uart: Record<string, number>): BoardDef["simPin"] =>
  (pin) => {
    const n = uart[pin] ?? (/^\d+$/.test(pin) && String(Number(pin)) === pin ? Number(pin) : NaN);
    return n < count ? `D${n}` : undefined;
  };

const S3_LEFT: Side = [
  ["3V3"],
  ["3V3.2", "3V3"],
  ["RST"],
  ...[
    "4",
    "5",
    "6",
    "7",
    "15",
    "16",
    "17",
    "18",
    "8",
    "3",
    "46",
    "9",
    "10",
    "11",
    "12",
    "13",
    "14",
  ].map((n): [string] => [n]),
  ["5V"],
  ["GND.1", "G"],
];
const S3_RIGHT: Side = [
  ["GND.2", "G"],
  ["TX"],
  ["RX"],
  ...[
    "1",
    "2",
    "42",
    "41",
    "40",
    "39",
    "38",
    "37",
    "36",
    "35",
    "0",
    "45",
    "48",
    "47",
    "21",
    "20",
    "19",
  ].map((n): [string] => [n]),
  ["GND.3", "G"],
  ["GND.4", "G"],
];

const S3_W = 110;
const S3_H = 300;
// ADC1 is GPIO 1–10. ADC2 (11–20) is left out, as on the DevKit V1: it is not usable with WiFi.
const S3_PINS = rows(
  S3_LEFT,
  S3_RIGHT,
  S3_W,
  60,
  espKind(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])),
);

const espArt = (w: number, h: number, chipY: number) =>
  // Module with its shield can and antenna at the top, two USB-C ports at the bottom.
  `<rect x="18" y="4" width="${w - 36}" height="${chipY - 8}" rx="2" fill="#c9ccd1" stroke="#8a8f96"/>` +
  `<path d="M24 10 h10 v6 h8 v-6 h8 v6 h8 v-6 h8 v6 h8 v-6 h10" fill="none" stroke="#6b7078" stroke-width="1.5"/>` +
  `<rect x="${w / 2 - 22}" y="${h - 14}" width="16" height="12" rx="2" fill="#b8b8b8" stroke="#888"/>` +
  `<rect x="${w / 2 + 6}" y="${h - 14}" width="16" height="12" rx="2" fill="#b8b8b8" stroke="#888"/>`;

export const esp32S3DevkitC1: PartDef = {
  type: "esp32-s3-devkitc-1",
  element: "iotsprout-esp32-s3-devkitc-1",
  label: "ESP32-S3 DevKitC-1",
  keywords: "esp32s3 s3 wifi",
  group: "boards",
  width: S3_W,
  height: S3_H,
  pins: S3_PINS,
  behaviors: [],
  draw: () =>
    draw({
      width: S3_W,
      height: S3_H,
      pins: S3_PINS,
      labels: labelsOf(S3_LEFT, S3_RIGHT),
      pcb: "#232629",
      art: espArt(S3_W, S3_H, 52),
      name: [S3_W / 2, 160, "ESP32-S3-DevKitC-1"],
      // The addressable RGB LED; LED_BUILTIN (digitalWrite) turns it white.
      led: [S3_W / 2, 272, "#f8fafc"],
    }),
  board: {
    id: "esp32-s3-devkitc-1",
    fqbn: "esp32:esp32:esp32s3",
    engine: "esp32",
    simPin: espSimPin(49, { TX: 43, RX: 44 }),
    supply: supply({ "3V3": 3.3, "5V": 5 }),
    internal: [
      ["GND.1", "GND.2", "GND.3", "GND.4"],
      ["3V3", "3V3.2"],
    ],
  },
};

const C3_LEFT: Side = [
  ["GND.1", "G"],
  ["3V3"],
  ["3V3.2", "3V3"],
  ["2"],
  ["3"],
  ["GND.2", "G"],
  ["RST"],
  ["GND.3", "G"],
  ["0"],
  ["1"],
  ["10"],
  ["GND.4", "G"],
  ["5V"],
  ["5V.2", "5V"],
  ["GND.5", "G"],
];
const C3_RIGHT: Side = [
  ["GND.6", "G"],
  ["TX"],
  ["RX"],
  ["GND.7", "G"],
  ["9"],
  ["8"],
  ["GND.8", "G"],
  ["7"],
  ["6"],
  ["5"],
  ["4"],
  ["GND.9", "G"],
  ["18"],
  ["19"],
  ["GND.10", "G"],
];

const C3_W = 110;
const C3_H = 230;
// ADC1 is GPIO 0–4 (ADC2 is GPIO 5 only and not usable with WiFi).
const C3_PINS = rows(C3_LEFT, C3_RIGHT, C3_W, 60, espKind(new Set([0, 1, 2, 3, 4])));

export const esp32C3DevkitM1: PartDef = {
  type: "esp32-c3-devkitm-1",
  element: "iotsprout-esp32-c3-devkitm-1",
  label: "ESP32-C3 DevKitM-1",
  keywords: "esp32c3 c3 risc-v wifi",
  group: "boards",
  width: C3_W,
  height: C3_H,
  pins: C3_PINS,
  behaviors: [],
  draw: () =>
    draw({
      width: C3_W,
      height: C3_H,
      pins: C3_PINS,
      labels: labelsOf(C3_LEFT, C3_RIGHT),
      pcb: "#232629",
      art: espArt(C3_W, C3_H, 52),
      name: [C3_W / 2, 130, "ESP32-C3-DevKitM-1"],
      led: [C3_W / 2, 210, "#f8fafc"],
    }),
  board: {
    id: "esp32-c3-devkitm-1",
    fqbn: "esp32:esp32:esp32c3",
    engine: "esp32",
    simPin: espSimPin(22, { TX: 21, RX: 20 }),
    supply: supply({ "3V3": 3.3, "5V": 5 }),
    internal: [grounds(C3_PINS), ["3V3", "3V3.2"], ["5V", "5V.2"]],
  },
};
