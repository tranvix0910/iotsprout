import type { PartDef, PinDef } from "./types";

const header = (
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
};

/** Board pin name → Arduino pin as sim-core names it ("13" → "D13", "A0" → "A0"). */
export function unoSimPin(pin: string): `D${number}` | `A${number}` | undefined {
  if (/^([0-9]|1[0-3])$/.test(pin)) return `D${Number(pin)}`;
  if (/^A[0-5]$/.test(pin)) return pin as `A${number}`;
  return undefined;
}

/** Supply voltage of a power pin, or undefined. */
export function unoSupply(pin: string): number | undefined {
  return pin === "5V" || pin === "VIN" ? 5 : pin === "3.3V" ? 3.3 : undefined;
}
