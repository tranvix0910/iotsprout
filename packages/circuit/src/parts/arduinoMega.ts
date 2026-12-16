import { header, headerSimPin, unoSupply } from "./arduinoUno";
import type { PartDef, PinDef } from "./types";

// Pin positions measured in a browser from wokwi-arduino-mega (@wokwi/elements 1.9.2, pinInfo).
const doubleRow: [number, number][] = [
  [22, 17.5],
  [24, 27.25],
  [26, 36.75],
  [28, 46.25],
  [30, 56],
  [32, 65.5],
  [34, 75],
  [36, 84.5],
  [38, 94.25],
  [40, 103.75],
  [42, 113.5],
  [44, 123],
  [46, 132.75],
  [48, 142.25],
  [50, 152],
  [52, 161.5],
];

/**
 * Arduino Mega 2560 (ATmega2560). Digital pins "0"–"53", analog "A0"–"A15". SCL/SDA by AREF are
 * the same signals as pins 21/20; the end header has pins 22–53 in two columns.
 */
export const arduinoMega: PartDef = {
  type: "arduino-mega",
  element: "wokwi-arduino-mega",
  label: "Arduino Mega 2560",
  group: "boards",
  width: 388,
  height: 192,
  pins: [
    { name: "SCL", kind: "digital", x: 90, y: 9 },
    { name: "SDA", kind: "digital", x: 100, y: 9 },
    { name: "AREF", kind: "passive", x: 109, y: 9 },
    { name: "GND.1", kind: "ground", x: 119, y: 9 },
    ...header([13, 12, 11, 10, 9, 8], [129, 138, 148, 157.5, 167.5, 177], 9, "digital"),
    ...header(
      [7, 6, 5, 4, 3, 2, 1, 0],
      [190, 200, 209.5, 219, 228.5, 238, 247.5, 257.5],
      9,
      "digital",
    ),
    ...header(
      [14, 15, 16, 17, 18, 19, 20, 21],
      [270.5, 280, 289.5, 299, 308.5, 318.5, 328, 337.5],
      9,
      "digital",
    ),
    { name: "5V.1", kind: "power", x: 361, y: 8 },
    { name: "5V.2", kind: "power", x: 371, y: 8 },
    ...doubleRow.flatMap(([n, y]): PinDef[] => [
      { name: String(n), kind: "digital", x: 361, y },
      { name: String(n + 1), kind: "digital", x: 371, y },
    ]),
    { name: "GND.4", kind: "ground", x: 361, y: 171.25 },
    { name: "GND.5", kind: "ground", x: 371, y: 171.25 },
    { name: "IOREF", kind: "passive", x: 136, y: 184.5 },
    { name: "RESET", kind: "passive", x: 145.5, y: 184.5 },
    { name: "3.3V", kind: "power", x: 155, y: 184.5 },
    { name: "5V", kind: "power", x: 164.5, y: 184.5 },
    { name: "GND.2", kind: "ground", x: 174.25, y: 184.5 },
    { name: "GND.3", kind: "ground", x: 183.75, y: 184.5 },
    { name: "VIN", kind: "power", x: 193.5, y: 184.5 },
    ...header(
      Array.from({ length: 16 }, (_, i) => `A${i}`),
      [
        208.5, 218, 227.5, 237.25, 246.75, 256.25, 266, 275.5, 290.25, 300, 309.5, 319.25, 328.75,
        338.5, 348, 357.75,
      ],
      184.5,
      "analog",
    ),
  ],
  behaviors: [],
  board: {
    id: "arduino-mega",
    sim: "mega",
    vcc: 5,
    fqbn: "arduino:avr:mega",
    simPin: headerSimPin(54, 16),
    supply: unoSupply,
    led: { prop: "led13", pin: "D13" },
    internal: [
      ["GND.1", "GND.2", "GND.3", "GND.4", "GND.5"],
      ["5V", "5V.1", "5V.2"],
      ["SCL", "21"],
      ["SDA", "20"],
    ],
  },
};
