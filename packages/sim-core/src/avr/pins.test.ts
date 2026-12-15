import { describe, expect, it } from "vitest";
import { ARDUINO_PINS, adcChannelOf, arduinoPinAt, pinOf } from "./pins";

describe("Arduino Uno pin map", () => {
  it.each([
    ["D0", "D", 0],
    ["D7", "D", 7],
    ["D8", "B", 0],
    ["D13", "B", 5],
    ["A0", "C", 0],
    ["A5", "C", 5],
  ] as const)("%s is port %s bit %i", (pin, port, bit) => {
    expect(pinOf(pin)).toEqual({ port, bit });
    expect(arduinoPinAt(port, bit)).toBe(pin);
  });

  it("covers 20 pins, all distinct", () => {
    const keys = ARDUINO_PINS.map((p) => JSON.stringify(pinOf(p)));
    expect(ARDUINO_PINS).toHaveLength(20);
    expect(new Set(keys).size).toBe(20);
  });

  it("maps analog channels", () => {
    expect(adcChannelOf("A3")).toBe(3);
    expect(adcChannelOf("D3")).toBeUndefined();
  });

  it("rejects unknown pins", () => {
    expect(() => pinOf("D14" as never)).toThrow(/Unknown/);
  });
});
