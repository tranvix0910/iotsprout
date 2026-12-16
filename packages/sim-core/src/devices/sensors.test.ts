import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { FlameSensor } from "./flameSensor";
import { HeartBeatSensor, pulseShape } from "./heartBeat";
import { Hx711, hx711CountsPerKg } from "./hx711";
import { MPU6050_I2C_ADDRESS, Mpu6050 } from "./mpu6050";
import { SoundSensor } from "./soundSensor";

const lines = (s: string) => s.trim().split(/\r\n/);

describe("MPU6050 over I2C (Adafruit MPU6050)", () => {
  it("passes begin() and reports acceleration, rotation and temperature", () => {
    const runner = runFixture("mpu6050");
    const out = collectSerial(runner);
    const mpu = new Mpu6050();
    mpu.accelX = 0.5;
    mpu.accelY = -0.25;
    mpu.accelZ = 1;
    mpu.rotationX = 90; // °/s
    mpu.rotationY = -45;
    mpu.rotationZ = 0;
    mpu.temperature = 30;
    runner.addI2CDevice(MPU6050_I2C_ADDRESS, mpu);
    runner.runFor(700);
    const [first, ...readings] = lines(out());
    expect(first).toBe("ok");
    expect(readings.length).toBeGreaterThanOrEqual(1);
    // The library reports m/s² (×9.80665) and rad/s; the 8 g range quantizes to 1/4096 g.
    expect(readings[0]).toBe("4.90 -2.45 9.81 1.571 -0.785 0.000 30.0");
    expect(mpu.awake).toBe(true);

    mpu.accelZ = -1;
    mpu.rotationZ = 200; // inside the sketch's ±250 °/s range
    runner.runFor(250);
    expect(lines(out()).at(-1)).toBe("4.90 -2.45 -9.81 1.571 -0.785 3.491 30.0");
  });

  it("clips at the full-scale range", () => {
    const runner = runFixture("mpu6050");
    const out = collectSerial(runner);
    const mpu = new Mpu6050();
    mpu.accelX = 10; // past the 8 g range
    mpu.rotationX = -400; // past 250 °/s
    runner.addI2CDevice(MPU6050_I2C_ADDRESS, mpu);
    runner.runFor(700);
    const [ax, , , gx] = lines(out())[1]!.split(" ").map(Number);
    expect(ax).toBeCloseTo((32767 / 4096) * 9.80665, 1);
    expect(gx).toBeCloseTo(((-32768 / 131) * Math.PI) / 180, 2);
  });

  it("is not found when absent or at the wrong address", () => {
    const runner = runFixture("mpu6050");
    const out = collectSerial(runner);
    runner.addI2CDevice(0x69, new Mpu6050()); // AD0 high; the sketch asks for 0x68
    runner.runFor(300);
    expect(out()).toBe("no mpu\r\n");
  });

  it("answers WHO_AM_I and resets to sleep", () => {
    const mpu = new Mpu6050();
    mpu.connect(true);
    mpu.write(0x75);
    mpu.connect(false);
    expect(mpu.read()).toBe(0x68);
    expect(mpu.awake).toBe(false);
  });
});

describe("HX711 load cell ADC (HX711 by Rob Tillaart)", () => {
  it("reads the weight as raw counts and follows changes", () => {
    const runner = runFixture("hx711");
    const out = collectSerial(runner);
    const hx = new Hx711(runner, "D3", "D2");
    hx.capacity = 5;
    hx.load = 1.25;
    runner.runFor(1000);
    const expected = Math.round(1.25 * hx711CountsPerKg(5));
    const values = lines(out()).slice(1).map(Number);
    expect(values.length).toBeGreaterThanOrEqual(3);
    for (const v of values) expect(v).toBe(expected);
    hx.load = -0.5; // pulling up on the cell gives negative counts
    runner.runFor(400);
    expect(Number(lines(out()).at(-1))).toBe(Math.round(-0.5 * hx711CountsPerKg(5)));
  });

  it("converts at 10 samples per second after settling", () => {
    const runner = runFixture("hx711");
    const out = collectSerial(runner);
    new Hx711(runner, "D3", "D2");
    runner.runFor(2000);
    // begin() resets the chip and its read() takes the first sample at 400 ms; loop() then
    // prints one every 100 ms: 0.5, 0.6, ..., 1.9 s.
    expect(lines(out()).slice(1)).toHaveLength(15);
  });

  it("tare() zeroes the offset and channel B uses its own reading", () => {
    const runner = runFixture("hx711");
    const out = collectSerial(runner);
    const hx = new Hx711(runner, "D3", "D2");
    hx.offset = 12_345;
    hx.channelB = -777;
    runner.runFor(600);
    expect(Number(lines(out()).at(-1))).toBe(12_345);
    runner.writeSerial("b");
    runner.runFor(500);
    expect(hx.gain).toBe(32);
    expect(Number(lines(out()).at(-1))).toBe(-777);
    runner.writeSerial("a");
    runner.runFor(500);
    expect(hx.gain).toBe(128);
    expect(Number(lines(out()).at(-1))).toBe(12_345);
  });

  it("powers down when SCK stays high and settles again", () => {
    const runner = runFixture("hx711");
    const out = collectSerial(runner);
    new Hx711(runner, "D3", "D2");
    runner.runFor(600);
    const before = lines(out()).length;
    runner.writeSerial("p");
    runner.runFor(150); // the sketch finishes the read in progress, then powers down and up
    const after = lines(out()).length;
    expect(after).toBe(before + 1);
    runner.runFor(250); // still settling: no reading for 400 ms after power-up
    expect(lines(out()).length).toBe(after);
    runner.runFor(200);
    expect(lines(out()).length).toBeGreaterThan(after);
  });

  it("times out with no module", () => {
    const runner = runFixture("hx711");
    runner.setPin("D3", true);
    const out = collectSerial(runner);
    runner.runFor(1700); // begin()'s read() gives up after 500 ms, then a 1 s wait
    expect(lines(out())).toEqual(["ready", "timeout"]);
  });

  it("uses the full input range for a full-scale load at gain 128", () => {
    // A 1 mV/V cell at full load fills 0.256 of the ±0.5·AVDD/128 input range (2^23 counts).
    expect(hx711CountsPerKg(50) * 50).toBeCloseTo(0.256 * 2 ** 23, 0);
  });
});

describe("flame sensor module", () => {
  it("drives AOUT and pulls DOUT low once AOUT falls below the threshold", () => {
    const runner = runFixture("sensor_module");
    const out = collectSerial(runner);
    const f = new FlameSensor(runner, { aout: "A0", dout: "D2" }, 2.5);
    runner.runFor(120);
    expect(lines(out()).at(-1)).toBe("1023 1");
    f.flame = 0.4; // AOUT 3 V, still above the threshold
    runner.runFor(120);
    expect(lines(out()).at(-1)).toBe(`${Math.round((3 / 5) * 1023)} 1`);
    f.flame = 0.8; // AOUT 1 V
    runner.runFor(120);
    expect(lines(out()).at(-1)).toBe(`${Math.round((1 / 5) * 1023)} 0`);
    expect(f.triggered).toBe(true);
    f.threshold = 0.5; // turning the trimmer down makes it less sensitive
    runner.runFor(120);
    expect(lines(out()).at(-1)!.endsWith(" 1")).toBe(true);
  });
});

describe("sound sensor", () => {
  const run = (level: number, frequency: number, threshold = 3) => {
    const runner = runFixture("sound");
    const out = collectSerial(runner);
    const s = new SoundSensor(runner, { aout: "A0", dout: "D2" }, threshold);
    s.level = level;
    s.frequency = frequency;
    runner.runFor(230);
    return lines(out())
      .slice(1)
      .map((l) => l.split(" ").map(Number));
  };

  it("is flat and DOUT quiet in silence", () => {
    for (const [p2p, pulses] of run(0, 1000)) {
      expect(p2p).toBeLessThanOrEqual(1);
      expect(pulses).toBe(0);
    }
  });

  it("AOUT swing follows loudness and DOUT pulses at the tone frequency", () => {
    for (const [p2p, pulses] of run(0.6, 200)) {
      // ±0.6·2.5 V is 3 V peak to peak, 614 counts; sampling every ~112 µs misses a little.
      expect(p2p).toBeGreaterThan(590);
      expect(p2p).toBeLessThanOrEqual(616);
      // 200 Hz for 50 ms is 10 periods, each one crossing 3 V.
      expect(Math.abs(pulses! - 10)).toBeLessThanOrEqual(1);
    }
  });

  it("a sound too quiet to reach the threshold leaves DOUT low", () => {
    for (const [, pulses] of run(0.15, 200)) expect(pulses).toBe(0);
  });
});

describe("heart beat sensor (PulseSensor Playground)", () => {
  it.each([
    [60, 13_000],
    [120, 8000],
  ])(
    "the library measures %i BPM",
    (bpm, ms) => {
      const runner = runFixture("heartbeat");
      const out = collectSerial(runner);
      const sensor = new HeartBeatSensor(runner, "A0");
      sensor.bpm = bpm;
      runner.runFor(ms);
      const readings = lines(out()).map(Number);
      // The library averages the last 10 beat intervals and seeds all 10 with the first one, which
      // is short because it starts counting mid-beat; after 10 more beats the average is exact.
      expect(readings.length).toBeGreaterThanOrEqual(11);
      expect(Math.abs(readings.at(-1)! - bpm)).toBeLessThanOrEqual(1);
      for (const r of readings) expect(Math.abs(r - bpm)).toBeLessThanOrEqual(bpm * 0.05);
    },
    60_000,
  );

  it("no finger, no beats", () => {
    const runner = runFixture("heartbeat");
    const out = collectSerial(runner);
    new HeartBeatSensor(runner, "A0").amplitude = 0;
    runner.runFor(5000);
    expect(out()).toBe("");
  });

  it("peaks once per beat", () => {
    expect(pulseShape(0.12)).toBeCloseTo(1, 2);
    expect(pulseShape(0.8)).toBeLessThan(0.01);
  });
});
