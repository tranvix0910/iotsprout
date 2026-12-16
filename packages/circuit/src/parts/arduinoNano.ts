import { header, headerSimPin, unoSupply } from "./arduinoUno";
import type { PartDef } from "./types";

// Pin positions measured in a browser from wokwi-arduino-nano (@wokwi/elements 1.9.2, pinInfo).
const top = [
  19.7, 29.3, 38.9, 48.5, 58.1, 67.7, 77.3, 86.9, 96.5, 106.1, 115.7, 125.3, 134.9, 144.5, 154.1,
];

/**
 * Arduino Nano (ATmega328P, like the Uno). Digital pins are "0"–"13", analog "A0"–"A7"; A6 and A7
 * are analog inputs only. The ICSP header repeats pins 11–13, 5V, GND and RESET.
 */
export const arduinoNano: PartDef = {
  type: "arduino-nano",
  element: "wokwi-arduino-nano",
  label: "Arduino Nano",
  group: "boards",
  width: 169.7,
  height: 67.27,
  pins: [
    ...header([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2], top.slice(0, 11), 4.8, "digital"),
    { name: "GND.2", kind: "ground", x: 125.3, y: 4.8 },
    { name: "RESET.2", kind: "passive", x: 134.9, y: 4.8 },
    ...header([0, 1], [144.5, 154.1], 4.8, "digital"),
    { name: "13", kind: "digital", x: 19.7, y: 62.4 },
    { name: "3.3V", kind: "power", x: 29.3, y: 62.4 },
    { name: "AREF", kind: "passive", x: 38.9, y: 62.4 },
    ...header(["A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7"], top.slice(3, 11), 62.4, "analog"),
    { name: "5V", kind: "power", x: 125.3, y: 62.4 },
    { name: "RESET", kind: "passive", x: 134.9, y: 62.4 },
    { name: "GND.1", kind: "ground", x: 144.5, y: 62.4 },
    { name: "VIN", kind: "power", x: 154.1, y: 62.4 },
    // ICSP header
    { name: "12.2", kind: "digital", x: 163.7, y: 43.2 },
    { name: "5V.2", kind: "power", x: 154.1, y: 43.2 },
    { name: "13.2", kind: "digital", x: 163.7, y: 33.6 },
    { name: "11.2", kind: "digital", x: 154.1, y: 33.6 },
    { name: "RESET.3", kind: "passive", x: 163.7, y: 24 },
    { name: "GND.3", kind: "ground", x: 154.1, y: 24 },
  ],
  behaviors: [],
  board: {
    id: "arduino-nano",
    sim: "nano",
    vcc: 5,
    fqbn: "arduino:avr:nano",
    simPin: headerSimPin(14, 8),
    supply: unoSupply,
    led: { prop: "led13", pin: "D13" },
    internal: [
      ["GND.1", "GND.2", "GND.3"],
      ["5V", "5V.2"],
      ["11", "11.2"],
      ["12", "12.2"],
      ["13", "13.2"],
      ["RESET", "RESET.2", "RESET.3"],
    ],
  },
};
