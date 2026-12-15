import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "./fixture";

const lastNumber = (s: string) => Number(s.trim().split(/\r?\n/).at(-1));

describe("ADC (analogRead)", () => {
  it.each([
    [0, 0],
    [2.5, 512],
    [5, 1023],
    [1.1, 225],
  ])("%f V reads %i ± 2", (volts, expected) => {
    const runner = runFixture("analog_read");
    const out = collectSerial(runner);
    runner.setAnalog("A0", volts);
    runner.runFor(100);
    expect(Math.abs(lastNumber(out()) - expected)).toBeLessThanOrEqual(2);
  });

  it("follows a changing voltage", () => {
    const runner = runFixture("analog_read");
    const out = collectSerial(runner);
    runner.setAnalog("A0", 1);
    runner.runFor(60);
    runner.setAnalog("A0", 4);
    runner.runFor(60);
    expect(Math.abs(lastNumber(out()) - 818)).toBeLessThanOrEqual(2);
  });

  it("rejects digital-only pins", () => {
    expect(() => runFixture("analog_read").setAnalog("D3", 1)).toThrow(/not an analog pin/);
  });
});
