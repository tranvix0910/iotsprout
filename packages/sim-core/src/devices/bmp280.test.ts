import { describe, expect, it, vi } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import {
  BMP280_DATASHEET_TRIM,
  BMP280_I2C_ADDRESS,
  Bmp280,
  bmp280Pressure,
  bmp280Temperature,
} from "./bmp280";

vi.setConfig({ testTimeout: 30_000 });

/** Minimal clock for register-level tests. */
const clock = () => ({ millis: 0 });

const readRegs = (dev: Bmp280, reg: number, n: number) => {
  dev.connect(true);
  dev.write(reg);
  dev.stop();
  dev.connect(false);
  const out = Array.from({ length: n }, () => dev.read());
  dev.stop();
  return out;
};
const writeReg = (dev: Bmp280, reg: number, value: number) => {
  dev.connect(true);
  dev.write(reg);
  dev.write(value);
  dev.stop();
};

describe("BMP280 compensation (datasheet section 3.11.3 and 8.2 example)", () => {
  it("matches the datasheet's worked example", () => {
    // Bosch BST-BMP280-DS001 table 'compensation example': adc_T = 519888, adc_P = 415148.
    const t = bmp280Temperature(519888, BMP280_DATASHEET_TRIM);
    expect(t.tFine).toBe(128422);
    expect(t.centi).toBe(2508);
    const p = bmp280Pressure(415148, t.tFine, BMP280_DATASHEET_TRIM);
    expect(p / 256).toBeCloseTo(100653.27, 1);
  });
});

describe("BMP280 registers", () => {
  it("has chip ID 0x58 and the trimming parameters little-endian at 0x88", () => {
    const dev = new Bmp280(clock());
    expect(readRegs(dev, 0xd0, 1)).toEqual([0x58]);
    const cal = readRegs(dev, 0x88, 24);
    // dig_T1 = 27504 = 0x6B70, dig_T2 = 26435 = 0x6743, dig_T3 = -1000 = 0xFC18.
    expect(cal.slice(0, 6)).toEqual([0x70, 0x6b, 0x43, 0x67, 0x18, 0xfc]);
    // dig_P9 = 6000 = 0x1770 is the last pair.
    expect(cal.slice(22)).toEqual([0x70, 0x17]);
  });

  it("reads 0x80000 (no data) until a measurement has run, and a soft reset clears ctrl_meas", () => {
    const dev = new Bmp280(clock());
    expect(readRegs(dev, 0xf7, 6)).toEqual([0x80, 0, 0, 0x80, 0, 0]);
    writeReg(dev, 0xf4, 0b101_101_11);
    expect(readRegs(dev, 0xf4, 1)).toEqual([0xb7]);
    writeReg(dev, 0xe0, 0xb6);
    expect(readRegs(dev, 0xf4, 2)).toEqual([0, 0]);
  });

  it("forced mode measures once, sets 'measuring' for the conversion time, then sleeps", () => {
    const c = clock();
    const dev = new Bmp280(c);
    dev.temperature = 25.08;
    dev.pressure = 100653.27;
    // osrs_t = osrs_p = x1, forced. Typical time 1 + 2·1 + 2·1 + 0.5 = 5.5 ms (section 3.8.1).
    writeReg(dev, 0xf4, 0b001_001_01);
    c.millis = 5;
    expect(readRegs(dev, 0xf3, 1)[0]! & 0x08).toBe(0x08);
    expect(readRegs(dev, 0xfa, 1)).toEqual([0x80]);
    c.millis = 6;
    expect(readRegs(dev, 0xf3, 1)[0]! & 0x08).toBe(0);
    expect(readRegs(dev, 0xf4, 1)[0]! & 0x03).toBe(0);
    // x1 oversampling gives 16-bit results: xlsb bits 7:4 are zero.
    const [, , pX, tM, tL, tX] = readRegs(dev, 0xf7, 6);
    expect(pX! & 0xf0).toBe(0);
    expect(tX! & 0xf0).toBe(0);
    const adcT = (tM! << 12) | (tL! << 4);
    // 16-bit resolution near 25 °C is about 0.005 °C (datasheet table 7).
    expect(bmp280Temperature(adcT, BMP280_DATASHEET_TRIM).centi).toBeGreaterThanOrEqual(2507);
    expect(bmp280Temperature(adcT, BMP280_DATASHEET_TRIM).centi).toBeLessThanOrEqual(2509);
  });

  it("clamps settings to the operating range (-40…85 °C, 300…1100 hPa)", () => {
    const dev = new Bmp280(clock());
    dev.temperature = 200;
    dev.pressure = 10;
    expect(dev.temperature).toBe(85);
    expect(dev.pressure).toBe(30000);
  });
});

describe("BMP280 with the Adafruit BMP280 library", () => {
  it("reads temperature, pressure and altitude in normal and forced mode", () => {
    const runner = runFixture("bmp280");
    const out = collectSerial(runner);
    const bmp = new Bmp280(runner);
    bmp.temperature = 25.08;
    bmp.pressure = 100653.27;
    runner.addI2CDevice(BMP280_I2C_ADDRESS, bmp);
    runner.runFor(300);
    bmp.temperature = 30.5;
    bmp.pressure = 98000;
    runner.writeSerial("f");
    runner.runFor(100);
    const lines = out().trim().split(/\r?\n/);
    expect(lines[0]).toBe("58");
    const [t1, p1, a1] = lines[1]!.split(" ").map(Number);
    expect(t1).toBe(25.08);
    expect(Math.abs(p1! - 100653.27)).toBeLessThan(0.3);
    // Library formula 44330·(1 − (p/1013.25 hPa)^0.1903), by hand: 56.08 m.
    expect(a1).toBeCloseTo(56.1, 1);
    const [t2, p2, a2] = lines[2]!.split(" ").map(Number);
    expect(Math.abs(t2! - 30.5)).toBeLessThanOrEqual(0.01);
    // 16-bit pressure resolution is 2.62 Pa (datasheet table 6).
    expect(Math.abs(p2! - 98000)).toBeLessThan(2.7);
    expect(Math.abs(a2! - 280.58)).toBeLessThan(0.4);
    expect(lines[3]).toBe("done");
  });
});
