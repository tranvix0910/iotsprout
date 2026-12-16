import { describe, expect, it, vi } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { A4988 } from "./a4988";

vi.setConfig({ testTimeout: 30_000 });

describe("A4988 stepper driver (Allegro A4988 datasheet)", () => {
  it("coil currents follow the translator table: Home is 45°, both phases at 70.71%", () => {
    const driver = new A4988(runFixture("blink"), {});
    const [a, b] = driver.coilCurrents();
    expect(a).toBeCloseTo(70.71, 2);
    expect(b).toBeCloseTo(70.71, 2);
  });

  it("steps in full, quarter and sixteenth modes; ENABLE, SLEEP and RESET behave", () => {
    const runner = runFixture("a4988");
    const out = collectSerial(runner);
    const driver = new A4988(runner, {
      step: "D3",
      dir: "D4",
      enable: "D5",
      ms1: "D6",
      ms2: "D7",
      ms3: "D8",
      sleep: "D9",
      reset: "D10",
    });
    const steps: Record<string, number> = {};
    const currents: Record<string, number[]> = {};
    let seen = 0;
    for (let t = 0; t < 600; t++) {
      runner.runFor(5);
      const names = out().trim().split(/\r?\n/).filter(Boolean);
      if (names.length > seen) {
        const name = names[seen++]!;
        steps[name] = driver.steps;
        currents[name] = driver.coilCurrents();
        if (name === "done") break;
        runner.writeSerial("n");
      }
    }
    // Hand count in full steps (1.8° motor, 200 steps per turn):
    expect(steps).toEqual({
      full: 200, // 200 full steps forward (DIR HIGH)
      quarter: 175, // 100 quarter steps back
      disabled: 175, // outputs off: the rotor does not follow the 50 quarter steps
      // Outputs back on: the rotor jumps to the nearest point with the translator's phase.
      // 50 quarter steps = 12.5 full steps = 3 electrical turns + half a step, so +0.5.
      enabled: 175.5,
      slept: 175.5, // STEP ignored while SLEEP is LOW
      sixteenth: 176.5, // 16 sixteenth steps = 1 full step
      reset: 176, // Home (45°) is the nearest one: half a step back
      done: 177,
    });
    expect(driver.angle).toBeCloseTo((177 * 1.8) % 360, 6);
    // Disabled outputs carry no current; Home after RESET is 45° again.
    expect(currents.disabled).toEqual([0, 0]);
    expect(currents.reset![0]).toBeCloseTo(70.71, 2);
    expect(currents.reset![1]).toBeCloseTo(70.71, 2);
  });
});
