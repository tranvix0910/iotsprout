import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { DcMotor } from "./dcMotor";
import { attachModel, type ModelBinding } from "./models";
import { BYJ48_HALF_STEPS_PER_TURN, Uln2003Stepper } from "./uln2003";

const motorOn = (part: string, plus: string, minus: string): ModelBinding => ({
  part,
  pins: { "+": plus, "-": minus },
  props: { rpm: 100 },
});

const l298 = (props: ModelBinding["props"] = {}): ModelBinding => ({
  part: "drv",
  pins: { ENA: "D9", IN1: "D8", IN2: "D7", IN3: "D5", IN4: "D4", "12V": "high", GND: "low" },
  props: { enaJumper: false, enbJumper: true, ...props },
});

describe("DC motor", () => {
  it("turns with the voltage across it, both ways, and stops when braked or floating", () => {
    const runner = runFixture("busy_loop");
    let a: number | undefined = 5;
    let b: number | undefined = 0;
    const m = new DcMotor(
      runner,
      () => a,
      () => b,
      60,
    );
    runner.runFor(250);
    expect(m.sample()).toBeCloseTo(60, 6);
    expect(m.angle).toBeCloseTo(90, 3); // 60 rpm = 360° a second
    [a, b] = [0, 5];
    m.update();
    runner.runFor(250);
    expect(m.sample()).toBeCloseTo(-60, 6);
    expect(m.angle).toBeCloseTo(0, 3);
    [a, b] = [5, 5];
    m.update();
    runner.runFor(100);
    expect(m.sample()).toBe(0);
    b = undefined;
    m.update();
    runner.runFor(100);
    expect(m.sample()).toBe(0);
    a = 2.5;
    b = 0;
    m.update();
    runner.runFor(100);
    expect(m.sample()).toBeCloseTo(30, 6);
  });

  it("follows an L298N's outputs: PWM on ENA is a fraction of full speed, IN3/IN4 reverse B", () => {
    const runner = runFixture("l298n");
    const out = collectSerial(runner);
    // The motors are attached before the driver they follow, as the page may list them.
    const a = attachModel(runner, "dc-motor", motorOn("ma", "drv:OUT1", "drv:OUT2"))!;
    const b = attachModel(runner, "dc-motor", motorOn("mb", "drv:OUT3", "drv:OUT4"))!;
    const drv = attachModel(runner, "l298n", l298())!;
    const ma = a.device as DcMotor;
    const mb = b.device as DcMotor;
    const window = (from: number, to: number) => {
      runner.runFor(from - runner.millis);
      ma.sample();
      mb.sample();
      runner.runFor(to - from);
      return [ma.sample(), mb.sample()];
    };
    expect(window(100, 450)[0]).toBeCloseTo(100, 0);
    const [half, back] = window(600, 950);
    expect(half! / 100).toBeCloseTo(128 / 255, 1);
    expect(back).toBeCloseTo(-100, 0);
    expect(window(1100, 1450)[0]).toBeCloseTo(-100, 0);
    expect(window(1600, 1950)[0]).toBe(0);
    expect(out()).toBe("full\r\nhalf\r\nreverse\r\nbrake\r\n");
    expect(drv.view!()).toEqual({ power: true });
    expect(a.view!()).toMatchObject({ speed: "0 rpm" });
  });

  it("leaves motors still without 12V, or with ENB's jumper off and ENB unwired", () => {
    const runner = runFixture("l298n");
    const unpowered = attachModel(runner, "dc-motor", motorOn("m1", "off:OUT1", "off:OUT2"))!;
    attachModel(runner, "l298n", {
      ...l298(),
      part: "off",
      pins: { ...l298().pins, "12V": undefined },
    });
    const noEnb = attachModel(runner, "dc-motor", motorOn("m2", "nj:OUT3", "nj:OUT4"))!;
    attachModel(runner, "l298n", { ...l298({ enbJumper: false }), part: "nj" });
    runner.runFor(400);
    expect((unpowered.device as DcMotor).sample()).toBe(0);
    expect((noEnb.device as DcMotor).sample()).toBe(0);
  });

  it("follows the L293D as well", () => {
    const runner = runFixture("l293d");
    const m = attachModel(runner, "dc-motor", motorOn("m", "hb:OUT1", "hb:OUT2"))!;
    attachModel(runner, "l293d", {
      part: "hb",
      pins: { EN1: "D9", IN1: "D8", IN2: "D7", VCC1: "high", VCC2: "high" },
      props: {},
    });
    runner.runFor(100);
    (m.device as DcMotor).sample();
    runner.runFor(350);
    expect((m.device as DcMotor).sample()).toBeCloseTo(100, 0);
  });

  it("runs from a board pin and a supply", () => {
    const runner = runFixture("blink");
    const m = attachModel(runner, "dc-motor", { pins: { "+": "D13", "-": "low" }, props: {} })!;
    runner.runFor(4000);
    // Blink holds D13 HIGH half the time: half of the default 200 rpm on average.
    expect((m.device as DcMotor).sample()).toBeCloseTo(100, -1);
  });
});

describe("28BYJ-48 stepper on a ULN2003 board", () => {
  it("turns 2048 full steps or 4096 half steps per output turn, lighting the coil LEDs", () => {
    const runner = runFixture("uln2003");
    const out = collectSerial(runner);
    const inst = attachModel(runner, "uln2003-stepper", {
      pins: { IN1: "D8", IN2: "D9", IN3: "D10", IN4: "D11", VCC: "high", GND: "low" },
      props: {},
    })!;
    const motor = inst.device as Uln2003Stepper;
    runner.runFor(500);
    expect(motor.steps).toBeGreaterThan(900);
    expect(motor.steps).toBeLessThan(1100);
    expect(motor.angle).toBeGreaterThan(160);
    // Two adjacent coils are on in full-step mode: two LEDs lit.
    const v = inst.view!() as Record<string, boolean>;
    const seen = [v.ledA, v.ledB, v.ledC, v.ledD].filter(Boolean).length;
    expect(seen).toBe(2);
    // The furthest it got is one output turn: 2048 full steps, back at 0°.
    let peak = 0;
    while (!out().includes("half")) {
      runner.runFor(0.1);
      peak = Math.max(peak, motor.halfSteps);
    }
    runner.runFor(5);
    expect(out()).toBe("full\r\nhalf\r\n");
    expect(peak).toBe(BYJ48_HALF_STEPS_PER_TURN);
    expect(peak / 2).toBe(2048);
    expect(motor.halfSteps).toBe(0);
    expect(inst.view!()).toEqual({ angle: 0, ledA: false, ledB: false, ledC: false, ledD: false });
  });

  it("holds with opposite coils or no supply", () => {
    const runner = runFixture("busy_loop");
    const { DDR, PORT } = runner.ports.B.portConfig;
    const pins = ["D8", "D9", "D10", "D11"] as const;
    const motor = new Uln2003Stepper(runner, [...pins]);
    const dead = new Uln2003Stepper(runner, [...pins], false);
    runner.cpu.writeData(DDR, 0x0f);
    const write = (bits: number) => {
      runner.cpu.writeData(PORT, bits);
      runner.runFor(1);
    };
    for (const bits of [0b0010, 0b0110, 0b0100]) write(bits);
    expect(motor.halfSteps).toBe(3);
    write(0b0101); // IN1 and IN3: opposite poles, no net pull
    expect(motor.halfSteps).toBe(3);
    write(0b1000); // IN4 from IN3 is two half steps on
    expect(motor.halfSteps).toBe(5);
    expect(dead.halfSteps).toBe(0);
    expect(dead.coils()).toEqual([false, false, false, false]);
  });
});
