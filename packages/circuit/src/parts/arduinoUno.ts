import type { BoardDef, PartDef, PinDef } from "./types";

export const header = (
  names: (string | number)[],
  xs: number[],
  y: number,
  kind: PinDef["kind"],
): PinDef[] => names.map((n, i) => ({ name: String(n), kind, x: xs[i] ?? 0, y }));

/** Arduino Uno. Digital pins are named "0"–"13" as in @wokwi/elements; analog "A0"–"A5". */
export const arduinoUno: PartDef = {
  type: "arduino-uno",
  element: "wokwi-arduino-uno",
  label: "Arduino Uno",
  group: "boards",
  width: 274.32,
  height: 201.6,
  pins: [
    ...header([13, 12, 11, 10, 9, 8], [125, 134.5, 144, 153.5, 163, 173], 9, "digital"),
    ...header(
      [7, 6, 5, 4, 3, 2, 1, 0],
      [189, 198.5, 208, 217.5, 227, 236.5, 246, 255.5],
      9,
      "digital",
    ),
    { name: "GND.1", kind: "ground", x: 115.5, y: 9 },
    { name: "AREF", kind: "passive", x: 106, y: 9 },
    { name: "3.3V", kind: "power", x: 150, y: 191.5 },
    { name: "5V", kind: "power", x: 160, y: 191.5 },
    { name: "GND.2", kind: "ground", x: 169.5, y: 191.5 },
    { name: "GND.3", kind: "ground", x: 179, y: 191.5 },
    { name: "VIN", kind: "power", x: 188.5, y: 191.5 },
    ...header(
      ["A0", "A1", "A2", "A3", "A4", "A5"],
      [208, 217.5, 227, 236.5, 246, 255.5],
      191.5,
      "analog",
    ),
  ],
  behaviors: [],
  board: {
    id: "arduino-uno",
    sim: "uno",
    vcc: 5,
    fqbn: "arduino:avr:uno",
    simPin: unoSimPin,
    supply: unoSupply,
    internal: [["GND.1", "GND.2", "GND.3"]],
    led: { prop: "led13", pin: "D13" },
  },
};

/**
 * Arduino Leonardo (ATmega32U4). @wokwi/elements has no Leonardo drawing; the Leonardo keeps the
 * Uno R3 header layout, so it uses the Uno's drawing and pin positions. Serial is the chip's own
 * USB port; pins 0 and 1 are Serial1.
 */
export const arduinoLeonardo: PartDef = {
  ...arduinoUno,
  type: "arduino-leonardo",
  label: "Arduino Leonardo",
  board: {
    ...arduinoUno.board!,
    id: "arduino-leonardo",
    fqbn: "arduino:avr:leonardo",
    sim: "leonardo",
  },
};

/** Board pin name → Arduino pin as sim-core names it ("13" → "D13", "A0" → "A0"). */
export function unoSimPin(pin: string): string | undefined {
  if (/^([0-9]|1[0-3])$/.test(pin)) return `D${Number(pin)}`;
  if (/^A[0-5]$/.test(pin)) return pin as `A${number}`;
  return undefined;
}

/** Supply voltage of a power pin, or undefined. Shared by the Nano and Mega ("5V.1" too). */
export function unoSupply(pin: string): number | undefined {
  const base = pin.replace(/\.\d+$/, "");
  return base === "5V" || base === "VIN" ? 5 : base === "3.3V" ? 3.3 : undefined;
}

/** Simulator pin for boards whose headers are named "0"–"N" and "A0"–"AM". */
export function headerSimPin(digital: number, analog: number): BoardDef["simPin"] {
  return (pin) => {
    const d = /^(\d+)$/.exec(pin);
    if (d && Number(d[1]) < digital && String(Number(d[1])) === pin) return `D${Number(d[1])}`;
    const a = /^A(\d+)$/.exec(pin);
    if (a && Number(a[1]) < analog && `A${Number(a[1])}` === pin) return `A${Number(a[1])}`;
    return undefined;
  };
}
