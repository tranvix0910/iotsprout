import type { I2CDevice } from "../avr/i2c";
import type { ModelRunner } from "./runner";

/** 7-bit I2C address (fixed). */
export const MS5837_I2C_ADDRESS = 0x76;

/** Standard sea-level pressure, mbar. */
export const SEA_LEVEL_MBAR = 1013.25;

/** Absolute pressure in mbar at `depth` m below the surface of a fluid (ρ in kg/m³). */
export function pressureAtDepth(depth: number, density = 1029, surface = SEA_LEVEL_MBAR): number {
  return surface + (density * 9.80665 * Math.max(0, depth)) / 100;
}

/**
 * Factory calibration of an MS5837-30BA: the typical coefficients C1–C6 printed in the
 * datasheet's example (TE MS5837-30BA, "Pressure and temperature calculation").
 */
export const MS5837_30BA_PROM = [0, 34982, 36352, 20328, 22354, 26646, 26146];

/** CRC-4 over the PROM words, as in the datasheet's application note (AN520). */
export function crc4(words: readonly number[]): number {
  const n = [...words, 0, 0].slice(0, 8);
  n[0]! &= 0x0fff;
  n[7] = 0;
  let rem = 0;
  for (let i = 0; i < 16; i++) {
    rem ^= i % 2 ? n[i >> 1]! & 0xff : n[i >> 1]! >> 8;
    for (let b = 8; b > 0; b--)
      rem = rem & 0x8000 ? ((rem << 1) ^ 0x3000) & 0xffff : (rem << 1) & 0xffff;
  }
  return (rem >> 12) & 0x0f;
}

/**
 * First and second order compensation of the MS5837-30BA datasheet: raw D1 (pressure) and D2
 * (temperature) to TEMP in 0.01 °C and P in 0.1 mbar. BigInt, as the datasheet's 64-bit
 * intermediate terms overflow a double's exact range.
 */
export function ms5837Compensate(
  prom: readonly number[],
  d1: number,
  d2: number,
): { temp: number; p: number } {
  const C = prom.map(BigInt);
  const D1 = BigInt(d1);
  const dT = BigInt(d2) - C[5]! * 256n;
  let sens = C[1]! * 32768n + (C[3]! * dT) / 256n;
  let off = C[2]! * 65536n + (C[4]! * dT) / 128n;
  let temp = 2000n + (dT * C[6]!) / 8388608n;
  let ti: bigint, offi: bigint, sensi: bigint;
  if (temp < 2000n) {
    ti = (3n * dT * dT) / 8589934592n;
    offi = (3n * (temp - 2000n) ** 2n) / 2n;
    sensi = (5n * (temp - 2000n) ** 2n) / 8n;
    if (temp < -1500n) {
      offi += 7n * (temp + 1500n) ** 2n;
      sensi += 4n * (temp + 1500n) ** 2n;
    }
  } else {
    ti = (2n * dT * dT) / 137438953472n;
    offi = (temp - 2000n) ** 2n / 16n;
    sensi = 0n;
  }
  off -= offi;
  sens -= sensi;
  temp -= ti;
  const p = ((D1 * sens) / 2097152n - off) / 8192n;
  return { temp: Number(temp), p: Number(p) };
}

/** Largest x in [0, 2^24) with f(x) <= target, for f increasing in x. */
function invert(f: (x: number) => number, target: number): number {
  let lo = 0;
  let hi = 0xffffff;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (f(mid) <= target) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Conversion time for OSR 256…8192 (datasheet maximum), ms. */
const CONVERSION_MS = [0.6, 1.17, 2.28, 4.54, 9.04, 18.08];

/**
 * A TE MS5837-30BA pressure sensor (the Blue Robotics Bar30 depth sensor) on I2C at 0x76, from
 * its datasheet. Commands: 0x1E reset, 0xA0–0xAC read PROM word 0–6 (two bytes, MSB first; word 0
 * carries the CRC-4 in bits 15:12), 0x40–0x4A convert D1 (pressure) and 0x50–0x5A convert D2
 * (temperature) at OSR 256–8192, 0x00 read the 24-bit ADC result (0 if the conversion is still
 * running or none was started). Raw values are found by inverting the datasheet compensation, so
 * the sketch's own maths gives back `pressure` and `temperature`.
 *
 * Range: 0–30 bar absolute, −20 to 85 °C. Resolution is the 0.1 mbar of the P output (about 1 mm
 * of water).
 *
 * Known limits: no noise and no OSR-dependent resolution; the 02BA variant (2 bar) is not modelled.
 */
export class Ms5837 implements I2CDevice {
  /** Absolute pressure, mbar. */
  pressure = SEA_LEVEL_MBAR;
  /** Water temperature, °C. */
  temperature = 20;
  readonly prom: number[];
  private command = -1;
  private out: number[] = [];
  private adc = 0;
  private converting: { kind: "D1" | "D2"; until: number } | undefined;
  private result: Record<"D1" | "D2", number> = { D1: 0, D2: 0 };

  constructor(private readonly runner: ModelRunner) {
    const words = [...MS5837_30BA_PROM];
    words[0] = crc4(words) << 12;
    this.prom = words;
  }

  connect(write: boolean): boolean {
    if (!write) this.prepareRead();
    return true;
  }

  write(byte: number): boolean {
    this.command = byte;
    if (byte === 0x1e) {
      this.converting = undefined;
      this.adc = 0;
    } else if ((byte & 0xf0) === 0x40 || (byte & 0xf0) === 0x50) {
      const osr = ((byte & 0x0f) >> 1) % CONVERSION_MS.length;
      const kind = (byte & 0xf0) === 0x40 ? "D1" : "D2";
      this.adc = 0;
      this.converting = { kind, until: this.runner.millis + CONVERSION_MS[osr]! };
    }
    return true;
  }

  read(): number {
    return this.out.shift() ?? 0;
  }

  /** Raw D1 and D2 that the datasheet compensation turns into the set pressure and temperature. */
  raw(): { d1: number; d2: number } {
    const t = Math.round(Math.min(85, Math.max(-20, this.temperature)) * 100);
    const d2 = invert((x) => ms5837Compensate(this.prom, 0, x).temp, t);
    const p = Math.round(Math.min(30000, Math.max(0, this.pressure)) * 10);
    const d1 = invert((x) => ms5837Compensate(this.prom, x, d2).p, p);
    return { d1, d2 };
  }

  private prepareRead(): void {
    const c = this.command;
    if (c >= 0xa0 && c <= 0xae) {
      const w = this.prom[(c - 0xa0) >> 1] ?? 0;
      this.out = [w >> 8, w & 0xff];
      return;
    }
    if (c === 0x00) {
      const conv = this.converting;
      if (conv && this.runner.millis >= conv.until) {
        this.converting = undefined;
        const r = this.raw();
        this.result = { D1: r.d1, D2: r.d2 };
        this.adc = this.result[conv.kind];
      } else if (conv) this.adc = 0;
      this.out = [(this.adc >> 16) & 0xff, (this.adc >> 8) & 0xff, this.adc & 0xff];
      this.adc = 0; // the result is read once
      return;
    }
    this.out = [];
  }
}
