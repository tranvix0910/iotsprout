import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { AnalogSensorModule, GasSensor, mq2Volts } from "./analogSensor";
import { PirSensor } from "./pir";
import { DEVICE_MODELS, MAX_PIXELS } from "./registry";
import { RotaryDialer } from "./rotaryDialer";
import { BiaxialStepper, StepperMotor } from "./stepper";
import type { Ws2812Strip } from "./ws2812";

describe("stepper motor (Arduino Stepper library)", () => {
  it("counts full steps in both directions on two motors", () => {
    const runner = runFixture("stepper");
    const out = collectSerial(runner);
    const motor = new BiaxialStepper(
      runner,
      { aPlus: "D8", aMinus: "D9", bPlus: "D10", bMinus: "D11" },
      { aPlus: "D4", aMinus: "D5", bPlus: "D6", bMinus: "D7" },
    );
    // 120 rpm at 200 steps/rev is one step every 2.5 ms; 100 steps take 250 ms.
    runner.runFor(240);
    expect(out()).toBe("");
    expect(Math.abs(motor.outer.steps - 96)).toBeLessThanOrEqual(1);
    runner.runFor(12);
    expect(out()).toBe("a\r\n");
    expect(motor.outer.steps).toBe(100);
    expect(motor.outer.angle).toBe(180);
    expect(motor.inner.steps).toBe(0);
    runner.runFor(300);
    expect(out()).toBe("a\r\nb\r\n");
    expect(motor.outer.steps).toBe(70);
    expect(motor.inner.steps).toBe(-50);
    expect(motor.inner.angle).toBe(270);
  });

  it("counts half steps, holds when unpowered, and reverses with one coil swapped", () => {
    const runner = runFixture("busy_loop");
    const pins = { aPlus: "D8", aMinus: "D9", bPlus: "D10", bMinus: "D11" } as const;
    const motor = new StepperMotor(runner, pins);
    const reversed = new StepperMotor(runner, {
      aPlus: "D9",
      aMinus: "D8",
      bPlus: "D10",
      bMinus: "D11",
    });
    const { DDR, PORT } = runner.ports.B.portConfig;
    runner.cpu.writeData(DDR, 0x0f);
    const write = (bits: number) => {
      runner.cpu.writeData(PORT, bits);
      runner.runFor(1);
    };
    // Half-step sequence onward from the rest position (A+ B+): B+, A- B+, A-, A- B-.
    for (const bits of [0b0100, 0b0110, 0b0010, 0b1010]) write(bits);
    expect(motor.halfSteps).toBe(4);
    expect(motor.steps).toBe(2);
    expect(reversed.halfSteps).toBe(-2);
    // All coils off: the rotor holds.
    write(0);
    expect(motor.halfSteps).toBe(4);
  });
});

describe("rotary phone dialer", () => {
  it.each([1, 5, 0])("the sketch counts the pulses of digit %i", (digit) => {
    const runner = runFixture("rotary_dialer");
    const out = collectSerial(runner);
    const dialer = new RotaryDialer(runner, "D2", "D3");
    runner.runFor(20);
    expect(dialer.dial(digit)).toBe(true);
    expect(dialer.dial(3)).toBe(false);
    runner.runFor(1400);
    expect(out()).toBe(`${digit}\r\n`);
    expect(dialer.dialing).toBeUndefined();
  });

  it("pulses at 10 per second with a 60/40 break/make ratio", () => {
    const runner = runFixture("rotary_dialer");
    const dialer = new RotaryDialer(runner, "D2", "D3");
    runner.runFor(20);
    // What digitalRead sees: PIND bit 2 is DIAL, bit 3 is PULSE.
    const pind = () => runner.cpu.data[runner.ports.D.portConfig.PIN] ?? 0;
    dialer.dial(3);
    const opened: number[] = [];
    const closed: number[] = [];
    let wasOpen = false;
    let offNormal = 0;
    for (let t = 0; t < 700; t++) {
      runner.runFor(1);
      if ((pind() & 0x04) === 0) offNormal++;
      const open = (pind() & 0x08) !== 0;
      if (open && !wasOpen) opened.push(runner.millis);
      if (!open && wasOpen) closed.push(runner.millis);
      wasOpen = open;
    }
    expect(opened).toHaveLength(3);
    expect(closed).toHaveLength(3);
    expect(opened[1]! - opened[0]!).toBeCloseTo(100, 0);
    expect(closed[0]! - opened[0]!).toBeCloseTo(60, 0);
    // Off normal from the start of the wind-up until 50 ms after the last pulse.
    expect(offNormal).toBeGreaterThanOrEqual(200 + 3 * 100 - 40 + 50 - 2);
    expect(offNormal).toBeLessThanOrEqual(200 + 3 * 100 - 40 + 50 + 2);
  });
});

describe("PIR motion sensor", () => {
  const changes = (out: string) =>
    out
      .trim()
      .split(/\r\n/)
      .filter(Boolean)
      .map((l) => [l[0], Number(l.slice(2))] as const);

  it("holds OUT high for delayTime, retriggers, then ignores motion for inhibitTime", () => {
    const runner = runFixture("pir");
    const out = collectSerial(runner);
    const pir = new PirSensor(runner, "D2");
    pir.delayTime = 0.5;
    pir.inhibitTime = 0.3;
    runner.runFor(100);
    expect(pir.motion()).toBe(true);
    runner.runFor(300);
    expect(pir.motion()).toBe(true); // retrigger at 400 ms: falls at 900 ms
    runner.runFor(550);
    expect(pir.output).toBe(false);
    expect(pir.motion()).toBe(false); // inside the inhibit window (900–1200 ms)
    runner.runFor(300);
    expect(pir.motion()).toBe(true);
    runner.runFor(100);
    const seen = changes(out());
    expect(seen.map(([l]) => l)).toEqual(["H", "L", "H"]);
    expect(seen[0]![1]).toBeCloseTo(100, -1);
    expect(seen[1]![1]).toBeCloseTo(900, -1);
    expect(seen[2]![1]).toBeCloseTo(1250, -1);
  });

  it("does not extend the pulse with retrigger off", () => {
    const runner = runFixture("pir");
    const out = collectSerial(runner);
    const pir = new PirSensor(runner, "D2");
    pir.delayTime = 0.5;
    pir.retrigger = false;
    runner.runFor(100);
    pir.motion();
    runner.runFor(300);
    expect(pir.motion()).toBe(false);
    runner.runFor(300);
    const seen = changes(out());
    expect(seen.map(([l]) => l)).toEqual(["H", "L"]);
    expect(seen[1]![1]).toBeCloseTo(600, -1);
  });
});

describe("MQ-2 gas sensor module", () => {
  const lastLine = (out: string) => out.trim().split(/\r\n/).at(-1)!.split(" ");

  it("raises AOUT with gas and pulls DOUT low above the threshold", () => {
    const runner = runFixture("gas_sensor");
    const out = collectSerial(runner);
    const gas = new GasSensor(runner, "A0", "D2");
    runner.runFor(120);
    const [clean, cleanFlag] = lastLine(out());
    expect(cleanFlag).toBe("ok");
    expect(Math.abs(Number(clean) - (mq2Volts(400) / 5) * 1023)).toBeLessThanOrEqual(2);
    gas.ppm = 8000;
    runner.runFor(120);
    const [dirty, dirtyFlag] = lastLine(out());
    expect(Number(dirty)).toBeGreaterThan(Number(clean));
    expect(Number(dirty)).toBeGreaterThan((4.4 / 5) * 1023);
    expect(dirtyFlag).toBe("GAS");
  });

  it("follows the datasheet's log-log curve: more gas, higher voltage, below 5 V", () => {
    let prev = 0;
    for (const ppm of [300, 1000, 3000, 10000]) {
      const v = mq2Volts(ppm);
      expect(v).toBeGreaterThan(prev);
      expect(v).toBeLessThan(5);
      prev = v;
    }
    expect(mq2Volts(1000)).toBeCloseTo(4, 5); // Rs = R0 at 1000 ppm, RL = 4·R0
  });

  it("a generic module sets any AOUT and its comparator", () => {
    const runner = runFixture("gas_sensor");
    const out = collectSerial(runner);
    const m = new AnalogSensorModule(runner, "A0", "D2");
    m.volts = 1;
    runner.runFor(60);
    expect(lastLine(out())).toEqual([String(Math.round((1 / 5) * 1023)), "ok"]);
    m.threshold = 0.5;
    runner.runFor(60);
    expect(lastLine(out())[1]).toBe("GAS");
    m.volts = 9;
    expect(m.volts).toBe(5);
  });

  it("AOUT wired to a digital pin reads as a logic level instead of throwing", () => {
    const runner = runFixture("pir");
    const out = collectSerial(runner);
    const m = DEVICE_MODELS["analog-sensor-module"]!(runner, { AOUT: "D2" }, { volts: 4 });
    runner.runFor(50);
    expect(out()).toMatch(/^H /);
    (m as AnalogSensorModule).volts = 1;
    runner.runFor(50);
    expect(out()).toMatch(/\r\nL /);
  });
});

describe("device model registry", () => {
  it("builds the LED ring from its part props and the ring reads all 16 pixels", () => {
    const runner = runFixture("led_ring");
    const ring = DEVICE_MODELS.ws2812!(runner, { DIN: "D2" }, { pixels: 16 }) as Ws2812Strip;
    runner.runFor(20);
    expect(ring.pixels).toHaveLength(16);
    ring.pixels.forEach((p, i) => expect(p).toEqual({ r: i * 16, g: 255 - i * 16, b: i }));
  });

  it("builds every model in this batch from a part's pins and props", () => {
    const runner = runFixture("blink");
    expect(DEVICE_MODELS.stepper!(runner, { "A+": "D8" }, {})).toBeInstanceOf(StepperMotor);
    expect(DEVICE_MODELS["biaxial-stepper"]!(runner, {}, {})).toBeInstanceOf(BiaxialStepper);
    expect(DEVICE_MODELS["rotary-dialer"]!(runner, { DIAL: "D2" }, {})).toBeInstanceOf(
      RotaryDialer,
    );
    const pir = DEVICE_MODELS.pir!(runner, { OUT: "D3" }, { delayTime: 2, retrigger: false });
    expect(pir).toMatchObject({ delayTime: 2, inhibitTime: 1.2, retrigger: false });
    const gas = DEVICE_MODELS["analog-sensor-module"]!(
      runner,
      { AOUT: "A0" },
      { ppm: 400, threshold: 4.4 },
    );
    expect(gas).toBeInstanceOf(GasSensor);
    expect(DEVICE_MODELS.ws2812!(runner, {}, {})).toBeUndefined();
    const huge = DEVICE_MODELS.ws2812!(runner, { DIN: "D2" }, { pixels: 1e9 }) as Ws2812Strip;
    expect(huge.pixels).toHaveLength(MAX_PIXELS);
  });
});
