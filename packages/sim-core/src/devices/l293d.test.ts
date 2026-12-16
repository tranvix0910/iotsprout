import { describe, expect, it, vi } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { L293d } from "./l293d";

vi.setConfig({ testTimeout: 30_000 });

describe("L293D motor driver (TI L293D datasheet)", () => {
  it("drives each half-H from its input when enabled, and turns it off otherwise", () => {
    const runner = runFixture("l293d");
    const out = collectSerial(runner);
    const driver = new L293d(runner, {
      en12: "D9",
      in1: "D7",
      in2: "D8",
      en34: "high",
      in3: "D6",
      in4: "D4",
    });
    const seen: Record<string, ReturnType<L293d["bridge"]>[]> = {};
    let count = 0;
    for (let t = 0; t < 200; t++) {
      runner.runFor(5);
      const names = out().trim().split(/\r?\n/).filter(Boolean);
      if (names.length > count) {
        const name = names[count++]!;
        driver.sample();
        runner.runFor(40); // average over many PWM periods (490 Hz and 976 Hz)
        seen[name] = [driver.bridge(1), driver.bridge(2)];
        if (name === "coast") break;
        runner.writeSerial("n");
      }
    }
    // Timer 1 (D9) is phase-correct PWM: duty = OCR/255. Timer 0 (D6) is fast PWM:
    // duty = (OCR + 1)/256, so 128 gives 129/256 = 0.504.
    expect(seen.forward![0]!.drive).toBeCloseTo(191 / 255, 2);
    expect(seen.forward![1]!.drive).toBeCloseTo(129 / 256, 2);
    expect(seen.reverse![0]!.drive).toBeCloseTo(-64 / 255, 2);
    expect(seen.brake![0]).toMatchObject({ drive: 0, state: "brake" });
    expect(seen.coast![0]).toMatchObject({ drive: 0, state: "coast" });
    expect(driver.outputs().slice(0, 2)).toEqual(["off", "off"]);
    // Motor voltage: VOH = VCC2 − 1.4 V, VOL = 1.2 V (typical, 0.6 A), so 12 − 2.6 = 9.4 V
    // across the motor at full drive, scaled by the average drive.
    expect(driver.motorVolts(seen.forward![0]!.drive, 12)).toBeCloseTo((191 / 255) * 9.4, 1);
  });
});
