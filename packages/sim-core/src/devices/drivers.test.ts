import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { A4988, a4988Microsteps } from "./a4988";
import { L293d } from "./l293d";
import { attachModel } from "./models";

const a4988Pins = {
  STEP: "D3",
  DIR: "D4",
  EN: "D5",
  MS1: "low",
  MS2: "low",
  MS3: "low",
  RST: "high",
  SLP: "high",
  VMOT: "high",
  VDD: "high",
  GND: "low",
};

describe("A4988 stepper driver", () => {
  it("decodes MS1–MS3 as the datasheet's table", () => {
    expect(a4988Microsteps(false, false, false)).toBe(1);
    expect(a4988Microsteps(true, false, false)).toBe(2);
    expect(a4988Microsteps(false, true, false)).toBe(4);
    expect(a4988Microsteps(true, true, false)).toBe(8);
    expect(a4988Microsteps(true, true, true)).toBe(16);
  });

  it("steps on STEP edges in DIR's direction, and holds while ENABLE is high", () => {
    const runner = runFixture("a4988");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "a4988", { pins: a4988Pins, props: {} })!;
    const driver = instance.device as A4988;
    runner.runFor(250);
    expect(out()).toBe("forward\r\n");
    expect(driver.fullSteps).toBe(200);
    expect(driver.angle).toBe(0); // one full turn of a 200-step motor
    runner.runFor(150);
    expect(out()).toBe("forward\r\nback\r\n");
    expect(driver.fullSteps).toBe(150);
    expect(driver.angle).toBe(270);
    runner.runFor(150);
    expect(out()).toMatch(/disabled\r\n$/);
    // The translator counted the 20 pulses, but the rotor was not driven.
    expect(driver.pulses).toBe(270);
    expect(driver.translator / 16).toBe(170);
    expect(driver.fullSteps).toBe(150);
    expect(instance.view!()).toEqual({ angle: 270, mode: "full step", driving: false });
  });

  it("microsteps at 1/16 and does nothing without motor power", () => {
    const runner = runFixture("a4988");
    const sixteenth = attachModel(runner, "a4988", {
      pins: { ...a4988Pins, MS1: "high", MS2: "high", MS3: "high" },
      props: {},
    })!.device as A4988;
    const unpowered = attachModel(runner, "a4988", {
      pins: { ...a4988Pins, VMOT: undefined },
      props: {},
    })!.device as A4988;
    runner.runFor(250);
    expect(sixteenth.fullSteps).toBe(200 / 16);
    expect(sixteenth.angle).toBeCloseTo(22.5, 6);
    expect(unpowered.fullSteps).toBe(0);
    expect(unpowered.driving).toBe(false);
  });

  it("goes to the coarser table's next position, snaps the rotor on re-enable", () => {
    const runner = runFixture("busy_loop");
    const { DDR, PORT } = runner.ports.D.portConfig;
    runner.cpu.writeData(DDR, 0b0011_1000); // D3 STEP, D4 DIR, D5 EN
    let port = 0b0001_0000; // DIR high, enabled
    const write = (bits: number) => {
      port = bits;
      runner.cpu.writeData(PORT, port);
    };
    const pulse = () => {
      write(port | 0b1000);
      write(port & ~0b1000);
    };
    const driver = new A4988(runner, {
      step: "D3",
      dir: "D4",
      enable: "D5",
      ms1: "high",
      ms2: "low",
      ms3: "low",
      reset: "high",
      sleep: "high",
    });
    write(port);
    pulse(); // half step: 8 sixteenths
    expect(driver.translator).toBe(8);
    // Full steps from a half-step position go to the next full-step position.
    const full = new A4988(runner, { step: "D3", dir: "D4", enable: "D5" });
    full.translator = 8;
    full.rotor = 8;
    pulse();
    expect(full.translator).toBe(16);
    expect(driver.translator).toBe(16);
    // Disable, take 5 full steps, re-enable: the rotor jumps by 4 steps (one electrical
    // cycle) to the coil position nearest where it rested, 1 step behind the translator.
    write(port | 0b10_0000);
    for (let i = 0; i < 5; i++) pulse();
    expect(full.rotor).toBe(16);
    write(port & ~0b10_0000);
    expect(full.translator).toBe(96);
    expect(full.rotor).toBe(96 - 64);
  });

  it("returns the translator home on RESET and ignores STEP until it is released", () => {
    const runner = runFixture("busy_loop");
    const { DDR, PORT } = runner.ports.D.portConfig;
    runner.cpu.writeData(DDR, 0b0101_1000); // D3 STEP, D4 DIR, D6 RESET
    runner.cpu.writeData(PORT, 0b0101_0000); // DIR high, out of reset
    const driver = new A4988(runner, { step: "D3", dir: "D4", reset: "D6" });
    const pulse = (base: number) => {
      runner.cpu.writeData(PORT, base | 0b1000);
      runner.cpu.writeData(PORT, base);
    };
    for (let i = 0; i < 6; i++) pulse(0b0101_0000);
    expect(driver.translator).toBe(96);
    runner.cpu.writeData(PORT, 0b0001_0000); // RESET low: home is the nearest 4-step phase
    expect(driver.translator).toBe(128);
    expect(driver.driving).toBe(false);
    pulse(0b0001_0000);
    expect(driver.translator).toBe(128);
    runner.cpu.writeData(PORT, 0b0101_0000);
    expect(driver.rotor).toBe(128);
  });
});

describe("L293D motor driver", () => {
  it("runs motor 1 at the PWM duty on EN1, reverses with the inputs, and brakes", () => {
    const runner = runFixture("l293d");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "l293d", {
      pins: {
        EN1: "D9",
        IN1: "D8",
        IN2: "D7",
        EN2: "low",
        VCC1: "high",
        VCC2: "high",
      },
      props: {},
    })!;
    const chip = instance.device as L293d;
    const window = (from: number, to: number) => {
      runner.runFor(from - runner.millis);
      chip.sample();
      runner.runFor(to - from);
      return chip.sample();
    };
    expect(window(100, 450)[0]).toBeCloseTo(1, 2);
    expect(window(600, 950)[0]).toBeCloseTo(128 / 255, 1);
    expect(window(1100, 1450)[0]).toBeCloseTo(-1, 2);
    expect(window(1600, 1950)).toEqual([0, 0]);
    expect(out()).toBe("full\r\nhalf\r\nreverse\r\nbrake\r\n");
    expect(chip.outputs()).toEqual([0, 0, "z", "z"]);
    const view = instance.view!() as Record<string, unknown>;
    expect(view.motor1Speed).toBe("0%");
    expect(view.motor2Speed).toBe("0%");
  });

  it("follows the function table and leaves motors still without VCC2", () => {
    const runner = runFixture("busy_loop");
    const chip = new L293d(runner, [
      { en: "high", inA: "high", inB: "low" },
      { en: "low", inA: "high", inB: "low" },
    ]);
    expect(chip.outputs()).toEqual([1, 0, "z", "z"]);
    runner.runFor(100);
    expect(chip.sample()).toEqual([1, 0]);
    // Independent meters: a second reader sees the whole history, not just the last window.
    const meter = chip.meter(0);
    runner.runFor(30);
    expect(chip.sample()).toEqual([1, 0]);
    expect(meter()).toBe(1);
    const unpowered = new L293d(runner, [{ en: "high", inA: "high" }, {}], false);
    runner.runFor(50);
    expect(unpowered.sample()).toEqual([0, 0]);
  });
});
