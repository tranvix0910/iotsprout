import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { Esc, ESC_ARM_MS, ESC_CAL_MS, ESC_FAILSAFE_MS } from "./esc";
import { attachModel, attachedParts } from "./models";
import { Pca9685 } from "./pca9685";
import { PulseMeter, type ServoSignal } from "./pulse";
import { Tb6612, tb6612Outputs } from "./tb6612";

describe("TB6612FNG motor driver", () => {
  it("follows the datasheet's H-SW control function", () => {
    // IN1, IN2, PWM, standby → O1, O2.
    expect(tb6612Outputs(true, true, true, false)).toEqual([0, 0]); // short brake
    expect(tb6612Outputs(false, true, true, false)).toEqual([0, 1]); // CCW
    expect(tb6612Outputs(false, true, false, false)).toEqual([0, 0]); // PWM low: short brake
    expect(tb6612Outputs(true, false, true, false)).toEqual([1, 0]); // CW
    expect(tb6612Outputs(true, false, false, false)).toEqual([0, 0]);
    expect(tb6612Outputs(false, false, true, false)).toEqual(["z", "z"]); // stop: off
    expect(tb6612Outputs(true, false, true, true)).toEqual(["z", "z"]); // standby
  });

  it("runs A forward and B backward at the PWM duty, brakes, then stands by", () => {
    const runner = runFixture("tb6612");
    const out = collectSerial(runner);
    const inst = attachModel(runner, "tb6612", {
      part: "tb",
      pins: {
        PWMA: "D5",
        AIN1: "D7",
        AIN2: "D8",
        PWMB: "D6",
        BIN1: "D4",
        BIN2: "D2",
        STBY: "D9",
        VM: "high",
        VCC: "high",
        GND: "low",
      },
      props: {},
    })!;
    const chip = inst.device as Tb6612;
    runner.runFor(100);
    chip.sample();
    runner.runFor(350);
    const [a, b] = chip.sample();
    expect(a).toBeCloseTo(1, 2);
    expect(b).toBeCloseTo(-128 / 255, 1);
    runner.runFor(200);
    chip.sample();
    runner.runFor(300);
    expect(chip.sample()).toEqual([0, 0]);
    expect(chip.outputs()).toEqual([0, 0, 0, 0]);
    runner.runFor(100);
    expect(out()).toBe("run\r\nbrake\r\nstandby\r\n");
    expect(chip.standby).toBe(true);
    expect(chip.outputs()).toEqual(["z", "z", "z", "z"]);
    expect(inst.outputs!.volts("AO1")).toBeUndefined();
  });

  it("does nothing without VM, and unwired inputs read LOW (pull-downs)", () => {
    const runner = runFixture("tb6612");
    const unpowered = new Tb6612(runner, [{ in1: "high", pwm: "high" }, {}], "high", false);
    const noStby = new Tb6612(runner, [{ in1: "high", pwm: "high" }, {}], undefined);
    runner.runFor(50);
    expect(unpowered.sample()).toEqual([0, 0]);
    expect(noStby.standby).toBe(true);
    expect(noStby.sample()).toEqual([0, 0]);
  });
});

describe("PCA9685 PWM controller", () => {
  const bytes = (dev: Pca9685, reg: number, ...data: number[]) => {
    dev.connect(true);
    dev.write(reg);
    for (const d of data) dev.write(d);
  };

  it("starts asleep with the datasheet reset values, all channels off", () => {
    const pca = new Pca9685();
    expect(pca.registers[0]).toBe(0x11);
    expect(pca.registers[1]).toBe(0x04);
    expect(pca.prescale).toBe(30);
    expect(pca.frequency).toBeCloseTo(25e6 / (4096 * 31), 6); // ~197 Hz
    expect(pca.sleeping).toBe(true);
    expect(pca.duty(0)).toBe(0);
  });

  it("sets the frequency only while asleep, and times pulses from ON and OFF", () => {
    const pca = new Pca9685();
    bytes(pca, 0xfe, 121);
    expect(pca.frequency).toBeCloseTo(50.03, 2); // 25e6 / (4096 · 122)
    bytes(pca, 0x00, 0x20); // wake, auto-increment
    bytes(pca, 0xfe, 3);
    expect(pca.prescale).toBe(121); // ignored while awake
    bytes(pca, 0x06, 0, 0, 205, 0); // ch0 ON 0, OFF 205
    expect(pca.duty(0)).toBeCloseTo(205 / 4096, 9);
    expect(pca.pulseUs(0)).toBeCloseTo((205 / 4096 / 50.0288) * 1e6, 3); // ≈ 1000 µs
    // ON after OFF wraps around the cycle.
    bytes(pca, 0x0a, 0x00, 0x0f, 0x00, 0x01); // ch1 ON 3840, OFF 256
    expect(pca.duty(1)).toBeCloseTo(512 / 4096, 9);
    // Full on, full off (full off wins).
    bytes(pca, 0x0e, 0, 0x10, 0, 0);
    expect(pca.duty(2)).toBe(1);
    bytes(pca, 0x0e, 0, 0x10, 0, 0x10);
    expect(pca.duty(2)).toBe(0);
    // ALL_LED writes every channel and reads as 0.
    bytes(pca, 0xfa, 0, 0, 0, 0x08);
    for (let n = 0; n < 16; n++) expect(pca.duty(n)).toBe(0.5);
    pca.connect(true);
    pca.write(0xfa);
    pca.connect(false);
    expect(pca.read()).toBe(0);
    // INVRT inverts the outputs.
    bytes(pca, 0x01, 0x14);
    expect(pca.duty(3)).toBe(0.5);
    bytes(pca, 0x06, 0, 0, 0, 0x04);
    expect(pca.duty(0)).toBe(0.75);
  });

  it("auto-increments from LED15_OFF_H back to MODE1, and stays put without AI", () => {
    const pca = new Pca9685();
    bytes(pca, 0x00, 0x30); // AI + sleep
    bytes(pca, 0x45, 0x00, 0x31); // LED15_OFF_H, then wraps to MODE1
    expect(pca.registers[0x45]).toBe(0);
    expect(pca.registers[0]).toBe(0x31);
    bytes(pca, 0x00, 0x10); // AI off
    bytes(pca, 0x06, 1, 2, 3);
    expect(pca.registers[6]).toBe(3);
    expect(pca.registers[7]).toBe(0);
  });

  it("sets RESTART when put to sleep with channels running, cleared by writing 1", () => {
    const pca = new Pca9685();
    bytes(pca, 0x00, 0x20);
    bytes(pca, 0x06, 0, 0, 0, 0x08);
    expect(pca.duty(0)).toBe(0.5);
    bytes(pca, 0x00, 0x30);
    expect(pca.registers[0]! & 0x80).toBe(0x80);
    expect(pca.duty(0)).toBe(0); // the oscillator is off
    bytes(pca, 0x00, 0xa0); // wake and write RESTART
    expect(pca.registers[0]! & 0x80).toBe(0);
    expect(pca.duty(0)).toBe(0.5);
  });

  it("is driven by a compiled sketch over Wire at 50 Hz", () => {
    const runner = runFixture("pca9685");
    const out = collectSerial(runner);
    const inst = attachModel(runner, "pca9685", {
      part: "pca",
      pins: { SDA: "A4", SCL: "A5", VCC: "high", GND: "low" },
      props: {},
    })!;
    // A servo wired to output 1 reads the PCA9685's pulse.
    const servo = attachModel(runner, "servo", {
      part: "sv",
      pins: { PWM: "pca:PWM1", "V+": "high", GND: "low" },
      props: {},
    })!;
    runner.runFor(100);
    expect(out()).toBe("prescale 121\r\nmode1 20\r\n");
    const pca = inst.device as Pca9685;
    expect(pca.frequency).toBeCloseTo(50, 1);
    // counts(1000) = 204: 204 / 4096 / 50.03 Hz.
    expect(pca.pulseUs(0)).toBeCloseTo(995.4, 0);
    expect(pca.pulseUs(1)).toBeCloseTo(1995.8, 0);
    expect(pca.duty(15)).toBe(1);
    expect(servo.actuators!()[""]!()).toBeCloseTo(1995.8, 0);
    const world = inst.actuators!();
    runner.runFor(500);
    expect(out()).toMatch(/moved\r\n$/);
    expect(world["0"]!()).toBeCloseTo(1498.2, 0); // counts(1500) = 307
    expect(servo.view!()).toEqual({ angle: 141 }); // Servo.h: (1995.8 − 544) / 1856 · 180°
  });
});

describe("Servo signal", () => {
  it("measures Servo.h pulses on a board pin to the µs", () => {
    const runner = runFixture("servo_steps");
    const out = collectSerial(runner);
    const inst = attachModel(runner, "servo", {
      part: "sv",
      pins: { PWM: "D9", "V+": "high", GND: "low" },
      props: {},
    })!;
    const signal = inst.device as ServoSignal;
    const pulse = inst.actuators!()[""]!;
    expect(pulse()).toBeNaN();
    runner.runFor(500);
    expect(signal.pulseUs).toBeGreaterThan(540);
    expect(signal.pulseUs).toBeLessThan(550); // write(0) = 544 µs
    expect(signal.pulses.count).toBeGreaterThan(20); // every 20 ms
    runner.runFor(800);
    expect(out()).toBe("90\r\n");
    expect(pulse()).toBeCloseTo(1472, -1); // 544 + 90/180 · 1856
    runner.runFor(1000);
    expect(pulse()).toBeCloseTo(2400, -1);
    // On a board pin the canvas draws the servo itself (live.ts), so there is no view.
    expect(inst.view).toBeUndefined();
  });

  it("gives no pulse without power", () => {
    const runner = runFixture("servo_steps");
    const inst = attachModel(runner, "servo", { pins: { PWM: "D9" }, props: {} })!;
    runner.runFor(100);
    expect(inst.actuators!()[""]!()).toBeNaN();
  });
});

describe("ESC", () => {
  /** An ESC on a pin the test drives itself: pulses of `us` every 20 ms for `ms`. */
  function drive() {
    const runner = runFixture("busy_loop");
    const { DDR, PORT } = runner.ports.B.portConfig; // D8–D13
    runner.cpu.writeData(DDR, 0x01);
    const esc = new Esc(runner, "D8");
    const send = (us: number, ms: number) => {
      for (let t = 0; t < ms; t += 20) {
        runner.cpu.writeData(PORT, 1);
        runner.runFor(us / 1000);
        runner.cpu.writeData(PORT, 0);
        runner.runFor(20 - us / 1000);
      }
    };
    return { runner, esc, send };
  }

  it("arms after a second of low throttle and maps 1000–2000 µs to 0–1", () => {
    const { esc, send } = drive();
    expect(esc.state).toBe("no-signal");
    send(1500, 400); // not low: stays disarmed
    expect(esc.state).toBe("disarmed");
    expect(esc.throttle).toBe(0);
    send(1000, ESC_ARM_MS - 100);
    expect(esc.state).toBe("disarmed");
    send(1000, 200);
    expect(esc.state).toBe("armed");
    send(1500, 40);
    expect(esc.throttle).toBeCloseTo(0.5, 2);
    send(2100, 40);
    expect(esc.throttle).toBe(1);
  });

  it("calibrates its range from a high-then-low start", () => {
    const { esc, send } = drive();
    send(1900, ESC_CAL_MS + 100);
    expect(esc.state).toBe("calibrate-low");
    expect(esc.maxUs).toBeCloseTo(1900, 0);
    send(1100, ESC_ARM_MS + 100);
    expect(esc.state).toBe("armed");
    expect(esc.minUs).toBeCloseTo(1100, 0);
    send(1500, 40);
    expect(esc.throttle).toBeCloseTo(0.5, 2);
  });

  it("cuts the motor and disarms when the signal stops", () => {
    const { runner, esc, send } = drive();
    send(1000, ESC_ARM_MS + 100);
    send(1600, 40);
    expect(esc.throttle).toBeCloseTo(0.6, 2);
    runner.runFor(ESC_FAILSAFE_MS + 10);
    expect(esc.throttle).toBe(0);
    expect(esc.state).toBe("no-signal");
    send(1600, 1500); // not low: must not re-arm, and no calibration after the first signal
    expect(esc.state).toBe("disarmed");
    expect(esc.throttle).toBe(0);
  });

  it("arms and throttles from a compiled Servo.h sketch", () => {
    const runner = runFixture("esc");
    const out = collectSerial(runner);
    const inst = attachModel(runner, "esc", {
      part: "esc1",
      pins: { SIG: "D9", VBAT: "high", GND: "low" },
      props: { kv: 2300, volts: 11.1 },
    })!;
    const esc = inst.device as Esc;
    const throttle = inst.actuators!()[""]!;
    runner.runFor(1900);
    expect(esc.state).toBe("armed");
    expect(throttle()).toBe(0);
    runner.runFor(500);
    expect(out()).toBe("arming\r\nhalf\r\n");
    expect(throttle()).toBeCloseTo(0.5, 1);
    runner.runFor(1000);
    expect(throttle()).toBeCloseTo(1, 1);
    expect(inst.view!()).toMatchObject({ state: "armed", throttle: "100%" });
  });
});

describe("PulseMeter", () => {
  it("reports NaN and Infinity before any pulse on an unwired pin", () => {
    const runner = runFixture("busy_loop");
    const m = new PulseMeter(runner, undefined);
    expect(m.width).toBeNaN();
    expect(m.sinceMs).toBe(Infinity);
  });
});

describe("actuator channels for the 3D world", () => {
  it("lists every attached part, and each reader meters on its own", () => {
    const runner = runFixture("l298n");
    attachModel(runner, "l298n", {
      part: "drv",
      pins: { ENA: "D9", IN1: "D8", IN2: "D7", IN3: "D5", IN4: "D4", "12V": "high" },
      props: { enaJumper: false, enbJumper: true },
    });
    const parts = attachedParts(runner);
    const drv = parts.get("drv")!;
    const world = drv.actuators!();
    expect(Object.keys(world)).toEqual(["A", "B"]);
    runner.runFor(100);
    drv.view?.();
    world.A!();
    world.B!();
    runner.runFor(1);
    expect(world.A!()).toBeCloseTo(1, 1);
    expect(world.B!()).toBe(-1);
    runner.runFor(600); // into "half": PWM 128 averaged over 10 ms
    world.A!();
    runner.runFor(10);
    expect(world.A!()).toBeCloseTo(128 / 255, 1);
  });
});
