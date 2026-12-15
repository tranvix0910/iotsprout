/** Arduino Uno pin names mapped to ATmega328P ports. */
export type PortName = "B" | "C" | "D";
export type ArduinoPin =
  `D${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13}` | `A${0 | 1 | 2 | 3 | 4 | 5}`;

export interface PortBit {
  port: PortName;
  bit: number;
}

const D_PINS: PortBit[] = [
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((bit) => ({ port: "D" as const, bit })), // D0–D7
  ...[0, 1, 2, 3, 4, 5].map((bit) => ({ port: "B" as const, bit })), // D8–D13
];

export const ARDUINO_PINS: readonly ArduinoPin[] = [
  ...D_PINS.map((_, i) => `D${i}` as ArduinoPin),
  ...[0, 1, 2, 3, 4, 5].map((i) => `A${i}` as ArduinoPin),
];

export function pinOf(pin: ArduinoPin): PortBit {
  const n = Number(pin.slice(1));
  const found = pin[0] === "D" ? D_PINS[n] : n <= 5 ? { port: "C" as const, bit: n } : undefined;
  if (!found) throw new Error(`Unknown Arduino pin: ${pin}`);
  return found;
}

export function arduinoPinAt(port: PortName, bit: number): ArduinoPin | undefined {
  return ARDUINO_PINS.find((p) => {
    const pb = pinOf(p);
    return pb.port === port && pb.bit === bit;
  });
}

/** ADC channel of an analog pin, or undefined for digital-only pins. */
export function adcChannelOf(pin: ArduinoPin): number | undefined {
  return pin[0] === "A" ? Number(pin.slice(1)) : undefined;
}
