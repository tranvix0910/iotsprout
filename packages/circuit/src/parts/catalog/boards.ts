import { unoSupply } from "../arduinoUno";
import type { BoardDef, PartDef } from "../types";

/**
 * Nano RP2040 Connect header → RP2040 GPIO, from the Arduino-Pico 6.5.0 variant
 * (variants/arduino_nano_connect/pins_arduino.h). The simulator names GPIO n "Dn", and
 * GPIO 26–29 "A0"–"A3". A6 and A7 go through the NINA WiFi module, which is not simulated.
 */
const NANO_CONNECT_GPIO: Record<string, number> = {
  RX: 1,
  TX: 0,
  D2: 25,
  D3: 15,
  D4: 16,
  D5: 17,
  D6: 18,
  D7: 19,
  D8: 20,
  D9: 21,
  D10: 5,
  D11: 7,
  D12: 4,
  D13: 6,
  A0: 26,
  A1: 27,
  A2: 28,
  A3: 29,
  A4: 12,
  A5: 13,
};
const nanoConnectSimPin: BoardDef["simPin"] = (pin) => {
  const gp = NANO_CONNECT_GPIO[pin];
  if (gp === undefined) return undefined;
  return gp >= 26 ? `A${gp - 26}` : `D${gp}`;
};

// Pin positions and sizes measured in Chrome from @wokwi/elements 1.9.2 (el.pinInfo and the
// element's main <svg>, mm converted to CSS px at 96 dpi).

/** Arduino Nano RP2040 Connect (RP2040, 3.3 V logic). */
export const nanoRp2040Connect: PartDef = {
  type: "nano-rp2040-connect",
  element: "wokwi-nano-rp2040-connect",
  label: "Arduino Nano RP2040 Connect",
  group: "boards",
  width: 168.46,
  height: 67.87,
  pins: [
    { name: "D12", kind: "digital", x: 20.1, y: 1 },
    { name: "D11", kind: "digital", x: 29.8, y: 1 },
    { name: "D10", kind: "digital", x: 39.3, y: 1 },
    { name: "D9", kind: "digital", x: 48.9, y: 1 },
    { name: "D8", kind: "digital", x: 58.5, y: 1 },
    { name: "D7", kind: "digital", x: 68.1, y: 1 },
    { name: "D6", kind: "digital", x: 77.7, y: 1 },
    { name: "D5", kind: "digital", x: 87.3, y: 1 },
    { name: "D4", kind: "digital", x: 96.9, y: 1 },
    { name: "D3", kind: "digital", x: 106.5, y: 1 },
    { name: "D2", kind: "digital", x: 116.1, y: 1 },
    { name: "GND.1", kind: "ground", x: 125.2, y: 1 },
    { name: "RESET", kind: "digital", x: 135.3, y: 1 },
    { name: "RX", kind: "digital", x: 153.9, y: 1 },
    { name: "TX", kind: "digital", x: 144.5, y: 1 },
    { name: "D13", kind: "digital", x: 20.1, y: 67.5 },
    { name: "3.3V", kind: "power", x: 29.7, y: 67.5 },
    { name: "AREF", kind: "passive", x: 39.3, y: 67.5 },
    { name: "A0", kind: "analog", x: 48.8, y: 67.5 },
    { name: "A1", kind: "analog", x: 58.5, y: 67.5 },
    { name: "A2", kind: "analog", x: 68, y: 67.5 },
    { name: "A3", kind: "analog", x: 77.6, y: 67.5 },
    { name: "A4", kind: "analog", x: 87.3, y: 67.5 },
    { name: "A5", kind: "analog", x: 96.9, y: 67.5 },
    { name: "A6", kind: "analog", x: 106.5, y: 67.5 },
    { name: "A7", kind: "analog", x: 116.1, y: 67.5 },
    { name: "5V", kind: "power", x: 125.5, y: 67.5 },
    { name: "RESET.2", kind: "digital", x: 134.9, y: 67.5 },
    { name: "GND.2", kind: "ground", x: 145.3, y: 67.5 },
    { name: "VIN", kind: "power", x: 154.1, y: 67.5 },
  ],
  behaviors: [],
  model: "rp2040",
  board: {
    id: "nano-rp2040-connect",
    fqbn: "rp2040:rp2040:arduino_nano_connect",
    engine: "rp2040",
    simPin: nanoConnectSimPin,
    supply: unoSupply,
    internal: [
      ["GND.1", "GND.2"],
      ["RESET", "RESET.2"],
    ],
  },
};

/** Franzininho DIY board with an ATtiny85. */
export const franzininho: PartDef = {
  type: "franzininho",
  element: "wokwi-franzininho",
  label: "Franzininho (ATtiny85)",
  group: "boards",
  width: 241.89,
  height: 113.39,
  pins: [
    { name: "GND.1", kind: "ground", x: 218.5, y: 23.3 },
    { name: "VCC.1", kind: "power", x: 218.5, y: 32.9 },
    { name: "PB4", kind: "analog", x: 218.5, y: 42.5 },
    { name: "PB5", kind: "analog", x: 218.5, y: 52.2 },
    { name: "PB3", kind: "analog", x: 218.5, y: 61.7 },
    { name: "PB2", kind: "digital", x: 218.5, y: 71.2 },
    { name: "PB1", kind: "digital", x: 218.5, y: 80.9 },
    { name: "PB0", kind: "digital", x: 218.5, y: 90.5 },
    { name: "VIN", kind: "power", x: 132.7, y: 8.1 },
    { name: "GND.2", kind: "ground", x: 142.9, y: 8.1 },
    { name: "VCC.2", kind: "power", x: 153, y: 8.1 },
  ],
  behaviors: [],
  model: "attiny85",
  board: {
    id: "franzininho",
    fqbn: "ATTinyCore:avr:attinyx5:chip=85,clock=16pll",
    engine: "attiny85",
    // The simulator names PBn "Dn" (Arduino pin n in ATTinyCore).
    simPin: (pin) => (/^PB[0-5]$/.test(pin) ? `D${Number(pin[2])}` : undefined),
    supply: (pin) => (/^(VCC\.[12]|VIN)$/.test(pin) ? 5 : undefined),
    internal: [
      ["GND.1", "GND.2"],
      ["VCC.1", "VCC.2"],
    ],
  },
};
