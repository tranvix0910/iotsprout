import { describe, expect, it, vi } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { Photodiode } from "./photodiode";

vi.setConfig({ testTimeout: 30_000 });

const lastNumber = (s: string) => Number(s.trim().split(/\r?\n/).at(-1));

describe("Photodiode (Vishay BPW34 class)", () => {
  it("photocurrent is linear in illuminance: 50 µA at 1 klx plus 2 nA dark current", () => {
    const pd = new Photodiode(runFixture("blink"), undefined);
    pd.lux = 0;
    expect(pd.microamps).toBeCloseTo(0.002, 6);
    pd.lux = 1000;
    expect(pd.microamps).toBeCloseTo(50.002, 6);
    pd.lux = 200;
    expect(pd.microamps).toBeCloseTo(10.002, 6);
  });

  it("with a 10 kΩ load the voltage is I·R, clipped at the 5 V supply", () => {
    const pd = new Photodiode(runFixture("blink"), undefined, 10_000);
    pd.lux = 1000;
    expect(pd.volts).toBeCloseTo(0.50002, 5);
    pd.lux = 20_000; // 1 mA · 10 kΩ = 10 V, but the output cannot pass the supply
    expect(pd.volts).toBe(5);
  });

  it("analogRead sees the load voltage", () => {
    const runner = runFixture("analog_read");
    const out = collectSerial(runner);
    const pd = new Photodiode(runner, "A0", 47_000);
    pd.lux = 1000;
    runner.runFor(100);
    // 50 µA · 47 kΩ = 2.35 V → 2.35 / 5 · 1024 = 481
    expect(Math.abs(lastNumber(out()) - 481)).toBeLessThanOrEqual(2);
    pd.lux = 100;
    runner.runFor(60);
    // 5 µA · 47 kΩ = 0.235 V → 48
    expect(Math.abs(lastNumber(out()) - 48)).toBeLessThanOrEqual(2);
  });
});
