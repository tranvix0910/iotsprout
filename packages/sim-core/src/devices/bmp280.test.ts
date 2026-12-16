import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { Bmp280, compensateP, compensateT } from "./bmp280";
import { attachModel } from "./models";

const lines = (out: string) => out.trim().split(/\r?\n/);
const reading = (line: string) => {
  const m = /^T=(-?[\d.]+) P=([\d.]+)$/.exec(line);
  if (!m) throw new Error(`not a reading: ${line}`);
  return { t: Number(m[1]), p: Number(m[2]) };
};

describe("BMP280 compensation (datasheet 3.12 worked example)", () => {
  it("turns the example raw readings into 25.08 °C and 100653.27 Pa", () => {
    const { tFine, centi } = compensateT(519888);
    expect(tFine).toBe(128422);
    expect(centi).toBe(2508);
    expect(compensateP(415148, tFine) / 256).toBeCloseTo(100653.27, 1);
  });

  it("finds raw readings that compensate back to the set values", () => {
    const runner = runFixture("busy_loop");
    const sensor = new Bmp280(runner);
    for (const [t, p] of [
      [22, 1013.25],
      [-12.5, 950],
      [40.3, 1080],
    ] as const) {
      const [adcP, adcT] = sensor.rawFor(t, p);
      const { tFine, centi } = compensateT(adcT);
      expect(centi / 100).toBeCloseTo(t, 2);
      expect(compensateP(adcP, tFine) / 25600).toBeCloseTo(p, 1);
    }
  });
});

describe("BMP280 (Adafruit BMP280 library)", () => {
  it("reads temperature and pressure over I2C at 0x76, and follows changes", () => {
    const runner = runFixture("bmp280");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "bmp280", {
      pins: { VCC: "high", GND: "low", SCL: "A5", SDA: "A4", CSB: "high", SDO: "low" },
      props: { temperature: 23.5, pressure: 1002 },
    })!;
    runner.runFor(300);
    const first = lines(out());
    expect(first[0]).toBe("ok");
    const r = reading(first[1]!);
    expect(r.t).toBeCloseTo(23.5, 1);
    expect(r.p).toBeCloseTo(1002, 1);
    instance.input!("temperature", -5);
    instance.input!("pressure", 2000); // clamped to the 1100 hPa the sensor measures
    runner.runFor(600);
    const last = reading(lines(out()).at(-1)!);
    expect(last.t).toBeCloseTo(-5, 1);
    expect(last.p).toBeCloseTo(1100, 1);
  });

  it("answers at 0x77 with SDO high, and not at 0x76", () => {
    const runner = runFixture("bmp280");
    const out = collectSerial(runner);
    attachModel(runner, "bmp280", {
      pins: { SCL: "A5", SDA: "A4", SDO: "high" },
      props: {},
    });
    runner.runFor(100);
    expect(out()).toBe("no sensor\r\n");
  });

  it("takes forced measurements over SPI with CSB on D10", () => {
    const runner = runFixture("bmp280_spi");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "bmp280", {
      pins: { SCL: "D13", SDA: "D11", SDO: "D12", CSB: "D10", VCC: "high", GND: "low" },
      props: { temperature: 31.2, pressure: 980.5 },
    })!;
    runner.runFor(200);
    const [ok, line] = lines(out());
    expect(ok).toBe("ok");
    const r = reading(line!);
    expect(r.t).toBeCloseTo(31.2, 1);
    expect(r.p).toBeCloseTo(980.5, 1);
    // x2 temperature and x16 pressure oversampling take about 43 ms per measurement.
    expect((instance.device as Bmp280).measureMs()).toBeGreaterThan(40);
  });

  it("reports measuring in status while a forced measurement runs", () => {
    const runner = runFixture("busy_loop");
    const sensor = new Bmp280(runner);
    sensor.connect(true);
    sensor.write(0xf4);
    sensor.write(0x25); // osrs_t x1, osrs_p x1, forced
    sensor.connect(true);
    sensor.write(0xf3);
    sensor.connect(false);
    expect(sensor.read()).toBe(0x08);
    runner.runFor(10);
    sensor.connect(true);
    sensor.write(0xf3);
    sensor.connect(false);
    expect(sensor.read()).toBe(0);
    // Chip id and soft reset.
    sensor.connect(true);
    sensor.write(0xd0);
    sensor.connect(false);
    expect(sensor.read()).toBe(0x58);
  });
});
