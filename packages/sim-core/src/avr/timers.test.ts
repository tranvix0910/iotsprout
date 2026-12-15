import { describe, expect, it } from "vitest";
import { runFixture } from "./fixture";

function edges(name: string, pin: "D9" | "D8", ms: number) {
  const runner = runFixture(name);
  const rising: number[] = [];
  const widths: number[] = [];
  let riseAt = 0;
  runner.onArduinoPin((p, high) => {
    if (p !== pin) return;
    if (high) rising.push((riseAt = runner.millis));
    else if (rising.length) widths.push(runner.millis - riseAt);
  });
  runner.runFor(ms);
  return { rising, widths };
}

describe("Timer1 (Servo)", () => {
  it("sends a 50 Hz pulse of about 1.5 ms for servo.write(90)", () => {
    // setup() takes about 50 ms before the first pulse, so run long enough for 10 periods.
    const { rising, widths } = edges("servo", "D9", 300);
    const periods = rising.slice(1).map((t, i) => t - (rising[i] ?? 0));
    expect(periods.length).toBeGreaterThanOrEqual(8);
    for (const p of periods) expect(Math.abs(p - 20)).toBeLessThan(0.2);
    for (const w of widths) {
      expect(w).toBeGreaterThan(1.4);
      expect(w).toBeLessThan(1.6);
    }
  });
});

describe("Timer2 (tone)", () => {
  it("plays 440 Hz on D8 within 1%", () => {
    const { rising } = edges("tone", "D8", 100);
    const span = (rising.at(-1) ?? 0) - (rising[0] ?? 0);
    const hz = ((rising.length - 1) / span) * 1000;
    expect(Math.abs(hz - 440) / 440).toBeLessThan(0.01);
  });
});
