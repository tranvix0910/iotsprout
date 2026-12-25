import { describe, expect, it } from "vitest";
import { formatSi, meterText, parseSi } from "./index";

describe("parseSi", () => {
  it.each([
    ["4k7", "Ω", 4700],
    ["4.7k", "Ω", 4700],
    ["4,7 kΩ", "Ω", 4700],
    ["1M", "Ω", 1e6],
    ["330", "Ω", 330],
    ["2n2", "F", 2.2e-9],
    ["100nF", "F", 1e-7],
    ["10 µF", "F", 1e-5],
    ["10u", "F", 1e-5],
    ["1e-7", "F", 1e-7],
    ["-2.5", "V", -2.5],
    ["10m", "H", 0.01],
  ])("reads %s in %s", (text, unit, value) => {
    expect(parseSi(text, unit)).toBeCloseTo(value, 12);
  });

  it.each(["", "abc", "4k7k", "k", "1..2", "10V"])("rejects %j as ohms", (text) => {
    expect(parseSi(text, "Ω")).toBeUndefined();
  });

  it("reads back what formatSi writes", () => {
    for (const v of [22e-12, 1e-7, 4.7e-4])
      expect(parseSi(formatSi(v, "F"), "F")).toBeCloseTo(v, 13);
  });
});

describe("meterText", () => {
  it.each([
    [undefined, "V", "----"],
    ["", "A", "----"],
    [0, "V", "0.00 V"],
    [4.996, "V", "5.00 V"],
    [-9, "V", "-9.00 V"],
    [0.6821, "V", "682 mV"],
    [12.34, "V", "12.3 V"],
    [0, "A", "0.00 mA"],
    [0.0123, "A", "12.3 mA"],
    [15e-6, "A", "15.0 µA"],
    [1.234, "A", "1.23 A"],
    [42, "A", "OL"],
  ] as const)("shows %s in %s as %s", (reading, unit, text) => {
    expect(meterText(reading, unit)).toBe(text);
  });
});
