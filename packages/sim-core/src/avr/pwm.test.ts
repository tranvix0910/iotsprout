import { describe, expect, it } from "vitest";
import type { ArduinoPin } from "./pins";
import { runFixture } from "./fixture";

// pwm_levels.ino holds analogWrite 0, 64, 128, 255 for 100 ms each on D9, D3 and D6.
describe.each(["D9", "D3", "D6"] as const)("PWM duty on %s", (pin: ArduinoPin) => {
  it("matches analogWrite within 1%", () => {
    const runner = runFixture("pwm_levels");
    runner.measureDuty(pin);
    const duties: number[] = [];
    for (let i = 0; i < 4; i++) {
      runner.runFor(10); // let the new level settle
      runner.resetDuty(pin);
      runner.runFor(80);
      duties.push(runner.getDuty(pin));
      runner.runFor(10);
    }
    [0, 64, 128, 255].forEach((level, i) => {
      expect(Math.abs((duties[i] ?? -1) - level / 255)).toBeLessThan(0.01);
    });
  });
});
