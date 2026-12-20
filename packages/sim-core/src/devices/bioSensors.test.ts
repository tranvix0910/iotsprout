import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { Fsr, type EmgSensor } from "./bioSensors";
import { attachModel } from "./models";

/** analog_read prints analogRead(A0) every 20 ms. */
function readings(model: string, pin: string, props: Record<string, number>) {
  const runner = runFixture("analog_read");
  const out = collectSerial(runner);
  const inst = attachModel(runner, model, {
    pins: { VCC: "high", GND: "low", [pin]: "A0" },
    props,
  })!;
  const read = (ms = 400) => {
    const before = out().length;
    runner.runFor(ms);
    return out().slice(before).trim().split(/\r?\n/).filter(Boolean).map(Number);
  };
  return { inst, read };
}
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

describe("EMG muscle sensor", () => {
  it("rests near 0.3 V and rises with activation to 3.5 V", () => {
    const { inst, read } = readings("emg-sensor", "SIG", { activation: 0 });
    const rest = mean(read());
    expect(rest).toBeCloseTo((0.3 / 5) * 1023, -1);
    inst.input!("activation", 1);
    const full = mean(read());
    expect(full).toBeCloseTo((3.5 / 5) * 1023, -1);
    inst.input!("activation", 0.5);
    expect(mean(read())).toBeCloseTo((rest + full) / 2, -1);
  });

  it("is noisy but deterministic", () => {
    const a = readings("emg-sensor", "SIG", { activation: 0.5 }).read(),
      b = readings("emg-sensor", "SIG", { activation: 0.5 }).read();
    expect(a).toEqual(b);
    expect(new Set(a).size).toBeGreaterThan(3);
    // 60 mV noise: about 12 counts either side.
    expect(Math.max(...a) - Math.min(...a)).toBeLessThan(80);
  });

  it("clamps activation to 0–1 from the canvas", () => {
    const { inst } = readings("emg-sensor", "SIG", { activation: 0 });
    inst.input!("activation", 7);
    expect((inst.device as EmgSensor).activation).toBe(1);
  });
});

describe("FSR 402 force sensor", () => {
  it("follows R = 6 kΩ·N / F in a 10 kΩ divider", () => {
    expect(Fsr.resistance(0.05)).toBe(1e7);
    expect(Fsr.resistance(1)).toBe(6000);
    expect(Fsr.resistance(10)).toBe(600);
    const { inst, read } = readings("fsr", "OUT", { force: 0 });
    expect(mean(read())).toBeLessThan(6);
    inst.input!("force", 1);
    // 5 V · 10 k / (10 k + 6 k) = 3.125 V.
    expect(mean(read())).toBeCloseTo((3.125 / 5) * 1023, -1);
    inst.input!("force", 10);
    expect(mean(read())).toBeCloseTo(((5 * 10) / 10.6 / 5) * 1023, -1);
  });
});
