import type { BoardDef, PartDef, PinDef } from "./types";

/**
 * Raspberry Pi Pico and Pico W. Header order from the Raspberry Pi Pico datasheet (pin 1 GP0 at
 * the top left, pins 1–20 down the left side, 21–40 up the right side; the Pico W has the same
 * header). @wokwi/elements 1.9.2 has no Pico, so these use the original drawing below, on the
 * canvas's 10 px grid rather than the real 2.54 mm pitch, like the logic parts.
 */
const LEFT = [
  "GP0",
  "GP1",
  "GND.1",
  "GP2",
  "GP3",
  "GP4",
  "GP5",
  "GND.2",
  "GP6",
  "GP7",
  "GP8",
  "GP9",
  "GND.3",
  "GP10",
  "GP11",
  "GP12",
  "GP13",
  "GND.4",
  "GP14",
  "GP15",
];
// Pins 40 down to 21, top to bottom on the right side.
const RIGHT = [
  "VBUS",
  "VSYS",
  "GND.5",
  "3V3_EN",
  "3V3",
  "ADC_VREF",
  "GP28",
  "GND.6",
  "GP27",
  "GP26",
  "RUN",
  "GP22",
  "GND.7",
  "GP21",
  "GP20",
  "GP19",
  "GP18",
  "GND.8",
  "GP17",
  "GP16",
];

const WIDTH = 80;
const TOP = 30; // room for the USB connector
const HEIGHT = TOP + 20 * 10;

const kindOf = (name: string): PinDef["kind"] =>
  name.startsWith("GND")
    ? "ground"
    : /^(VBUS|VSYS|3V3)$/.test(name)
      ? "power"
      : /^GP2[6-8]$/.test(name)
        ? "analog"
        : /^GP\d+$/.test(name)
          ? "digital"
          : "passive";

const PINS: PinDef[] = [
  ...LEFT.map((name, i) => ({ name, kind: kindOf(name), x: 0, y: TOP + 5 + i * 10 })),
  ...RIGHT.map((name, i) => ({ name, kind: kindOf(name), x: WIDTH, y: TOP + 5 + i * 10 })),
];

/** "GP25" → "D25", "GP26" → "A0": the simulator's RP2040 names (sim-core createEngine). */
const simPin: BoardDef["simPin"] = (pin) => {
  const m = /^GP(\d+)$/.exec(pin);
  if (!m) return undefined;
  const n = Number(m[1]);
  return n >= 26 ? `A${n - 26}` : `D${n}`;
};

const picoBoard = (id: BoardDef["id"], fqbn: string, engine: BoardDef["engine"]): BoardDef => ({
  id,
  fqbn,
  engine,
  simPin,
  // 3V3 is the regulator's output; VSYS and VBUS carry the 5 V from USB.
  supply: (pin) => (pin === "3V3" ? 3.3 : pin === "VSYS" || pin === "VBUS" ? 5 : undefined),
  internal: [PINS.filter((p) => p.kind === "ground").map((p) => p.name)],
});

export const piPico: PartDef = {
  type: "pi-pico",
  element: "iotsprout-pi-pico",
  label: "Raspberry Pi Pico",
  keywords: "rp2040 rpi",
  group: "boards",
  width: WIDTH,
  height: HEIGHT,
  pins: PINS,
  behaviors: [],
  board: picoBoard("pi-pico", "rp2040:rp2040:rpipico", "rp2040"),
};

/**
 * Pico W. The simulator has no CYW43 WiFi chip: the runner reports a Pico's VSYS reading, so
 * the core drives LED_BUILTIN on GP25 as on the Pico, and WiFi.begin() never connects.
 */
export const piPicoW: PartDef = {
  ...piPico,
  type: "pi-pico-w",
  element: "iotsprout-pi-pico-w",
  label: "Raspberry Pi Pico W",
  keywords: "rp2040 rpi wifi",
  board: picoBoard("pi-pico-w", "rp2040:rp2040:rpipicow", "picow"),
};

/** Original SVG of the Pico, sized like the part; `#led` is the on-board LED. */
export function drawPico(wireless: boolean): string {
  const pads = PINS.map((p) => {
    const x = p.x === 0 ? 2 : WIDTH - 10;
    const label = p.name.replace(/\.\d+$/, "");
    const tx = p.x === 0 ? 13 : WIDTH - 13;
    const anchor = p.x === 0 ? "start" : "end";
    return (
      `<rect x="${x}" y="${p.y - 3}" width="8" height="6" rx="1" fill="#d4af37"/>` +
      `<text x="${tx}" y="${p.y + 1.8}" font-size="5" text-anchor="${anchor}" ` +
      `font-family="Arial, sans-serif" fill="#ffffff">${label}</text>`
    );
  }).join("");
  // The middle column between the two label columns (x 28–48) holds the chip, the name and,
  // on the Pico W, the radio module near the bottom edge, so nothing covers a pin label.
  const chip = `<rect x="29" y="104" width="22" height="22" fill="#222"/>`;
  const radio = wireless
    ? `<rect x="29" y="${HEIGHT - 26}" width="22" height="18" fill="#9aa"/>`
    : "";
  const nameY = 160;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" ` +
    `viewBox="0 0 ${WIDTH} ${HEIGHT}">` +
    `<rect x="0" y="${TOP - 6}" width="${WIDTH}" height="${HEIGHT - TOP + 6}" rx="4" fill="#1b7f3b"/>` +
    `<rect x="26" y="0" width="28" height="${TOP}" rx="2" fill="#b8b8b8"/>` +
    chip +
    radio +
    // The on-board LED sits beside the USB connector, above the first row of pads.
    `<circle id="led" cx="17" cy="${TOP - 1}" r="2.5" fill="#3b2a00" stroke="#111"/>` +
    `<text x="40" y="${nameY}" font-size="7" text-anchor="middle" ` +
    `transform="rotate(-90 40 ${nameY})" dominant-baseline="middle" ` +
    `font-family="Arial, sans-serif" fill="#ffffff">${wireless ? "Pico W" : "Pico"}</text>` +
    pads +
    `</svg>`
  );
}
