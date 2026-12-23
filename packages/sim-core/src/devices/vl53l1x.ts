import type { I2CDevice } from "../avr/i2c";
import type { ModelRunner } from "./runner";
import { gaussian } from "./vl53l0x";

/** 7-bit I2C address at power-up (datasheet: 0x52 as an 8-bit write address). */
export const VL53L1X_I2C_ADDRESS = 0x29;

// Registers (16-bit addresses) from the VL53L1X register map in ST's ULD/API (STSW-IMG007).
const GPIO__TIO_HV_STATUS = 0x0031;
const RANGE_CONFIG__VCSEL_PERIOD_A = 0x0060;
const SYSTEM__INTERMEASUREMENT_PERIOD = 0x006c;
const SYSTEM__INTERRUPT_CLEAR = 0x0086;
const SYSTEM__MODE_START = 0x0087;
const RESULT__RANGE_STATUS = 0x0089;
const RESULT__STREAM_COUNT = 0x008b;
const RESULT__DSS_ACTUAL_EFFECTIVE_SPADS_SD0 = 0x008c;
const RESULT__AMBIENT_COUNT_RATE_MCPS_SD0 = 0x0090;
const RESULT__FINAL_RANGE_MM_SD0 = 0x0096;
const RESULT__PEAK_SIGNAL_RATE_SD0 = 0x0098;
const RESULT__OSC_CALIBRATE_VAL = 0x00de;
const FIRMWARE__SYSTEM_STATUS = 0x00e5;
const IDENTIFICATION__MODEL_ID = 0x010f;
const OSC_MEASURED__FAST_OSC__FREQUENCY = 0x0006;

/** Range status codes (ST API): 9 = range complete, 4 = no target (signal fail). */
const RANGE_COMPLETE = 9;
const NO_TARGET = 4;
/** The range gain the ST API applies to the raw result (tuning default 2011/2048). */
const GAIN = 2011 / 2048;
/** OSC_CALIBRATE_VAL: oscillator ticks per ms, a typical factory value. */
const OSC_CAL = 0x01e0;

/** Maximum range per distance mode (datasheet table 3, dark conditions, white target), mm. */
const MAX_RANGE: Record<number, number> = { 0x07: 1360, 0x0b: 2900, 0x0f: 4000 };

/**
 * An ST VL53L1X long-range time-of-flight sensor on I2C, as its datasheet (DS12385) and ST's
 * register-level API describe it. Registers have 16-bit addresses (MSB first) and reads
 * auto-increment. The model reports its model ID 0xEACC at 0x010F and a booted firmware at
 * 0x00E5; writing SYSTEM__MODE_START (0x0087) with 0x10 takes one measurement, 0x40 ranges
 * continuously every inter-measurement period, 0x80 stops. A finished measurement drives the
 * interrupt status bit GPIO__TIO_HV_STATUS (0x0031) bit 0 low (active-low, the default), until
 * SYSTEM__INTERRUPT_CLEAR (0x0086) is written. The result block from 0x0089 holds the range
 * status, stream count, effective SPADs, rates and the range in mm before the API's 2011/2048
 * gain, so the sketch reads back `distance`.
 *
 * The distance mode follows RANGE_CONFIG__VCSEL_PERIOD_A (0x0060) as the sketch's setDistanceMode
 * writes it: short (1.36 m), medium (2.9 m) or long (4 m). Below 40 mm or beyond the mode's
 * range the result is "no target" (status 4).
 *
 * Known limits: the timing budget is fixed at 50 ms (the Pololu library's default); readings are
 * not slowed by a longer budget nor less noisy with it. No region of interest, no address
 * change, no GPIO1 pin; ambient light is not modelled.
 */
export class Vl53l1x implements I2CDevice {
  /** Distance to the target in mm. */
  distance = 1000;
  /** Gaussian noise added to each reading, mm (1 sigma). */
  noise = 0;
  random: () => number = Math.random;
  /** Timing budget, ms. */
  readonly budgetMs = 50;
  private readonly regs = new Uint8Array(0x10000);
  private pointer = 0;
  private addressBytes = 0;
  private mode: "single" | "continuous" | undefined;
  private readyAt: number | undefined;
  private stream = 0;

  constructor(private readonly runner: ModelRunner) {
    this.set16(IDENTIFICATION__MODEL_ID, 0xeacc);
    this.regs[FIRMWARE__SYSTEM_STATUS] = 0x01;
    this.regs[GPIO__TIO_HV_STATUS] = 0x01;
    this.regs[RANGE_CONFIG__VCSEL_PERIOD_A] = 0x0f;
    this.set16(OSC_MEASURED__FAST_OSC__FREQUENCY, 0xb000);
    this.set16(RESULT__OSC_CALIBRATE_VAL, OSC_CAL);
  }

  connect(write: boolean): boolean {
    if (write) this.addressBytes = 2;
    return true;
  }

  write(byte: number): boolean {
    if (this.addressBytes > 0) {
      this.pointer = this.addressBytes === 2 ? byte << 8 : this.pointer | byte;
      this.addressBytes--;
      return true;
    }
    this.store(this.pointer, byte);
    this.pointer = (this.pointer + 1) & 0xffff;
    return true;
  }

  read(): number {
    this.update();
    const v = this.regs[this.pointer]!;
    this.pointer = (this.pointer + 1) & 0xffff;
    return v;
  }

  private set16(reg: number, v: number): void {
    this.regs[reg] = (v >> 8) & 0xff;
    this.regs[reg + 1] = v & 0xff;
  }

  private store(reg: number, value: number): void {
    if (reg === IDENTIFICATION__MODEL_ID || reg === IDENTIFICATION__MODEL_ID + 1) return;
    if (reg === FIRMWARE__SYSTEM_STATUS) return;
    if (reg === SYSTEM__INTERRUPT_CLEAR) {
      if (value & 1) {
        this.regs[GPIO__TIO_HV_STATUS]! |= 0x01;
        if (this.mode === "continuous") this.schedule();
      }
      return;
    }
    if (reg === SYSTEM__MODE_START) {
      if (value & 0x80) {
        this.mode = undefined;
        this.readyAt = undefined;
      } else if (value & 0x40) {
        this.mode = "continuous";
        this.schedule();
      } else if (value & 0x10) {
        this.mode = "single";
        this.schedule();
      }
      return;
    }
    // GPIO__TIO_HV_STATUS bit 0 is the interrupt status, read-only; the sketch sets bit 1.
    if (reg === GPIO__TIO_HV_STATUS) {
      this.regs[reg] = (value & ~1) | (this.regs[reg]! & 1);
      return;
    }
    this.regs[reg] = value;
  }

  /** Measurement interval: the timing budget, or the inter-measurement period if longer. */
  private intervalMs(): number {
    if (this.mode !== "continuous") return this.budgetMs;
    const r = this.regs;
    const p = SYSTEM__INTERMEASUREMENT_PERIOD;
    const ticks = ((r[p]! << 24) | (r[p + 1]! << 16) | (r[p + 2]! << 8) | r[p + 3]!) >>> 0;
    return Math.max(this.budgetMs, ticks / OSC_CAL);
  }

  private schedule(): void {
    this.readyAt = this.runner.millis + this.intervalMs();
  }

  private update(): void {
    if (this.readyAt === undefined || this.runner.millis < this.readyAt) return;
    this.readyAt = undefined;
    if (this.mode === "single") this.mode = undefined;
    const max = MAX_RANGE[this.regs[RANGE_CONFIG__VCSEL_PERIOD_A]!] ?? 4000;
    const mm = this.distance + this.noise * gaussian(this.random);
    const valid = mm >= 40 && mm <= max;
    this.stream = (this.stream + 1) & 0xff || 1;
    this.regs[RESULT__RANGE_STATUS] = valid ? RANGE_COMPLETE : NO_TARGET;
    this.regs[RESULT__STREAM_COUNT] = this.stream;
    // Plausible rates so the library's dynamic SPAD selection has something to divide by.
    this.set16(RESULT__DSS_ACTUAL_EFFECTIVE_SPADS_SD0, 0x2000);
    this.set16(RESULT__AMBIENT_COUNT_RATE_MCPS_SD0, 0x0010);
    this.set16(RESULT__PEAK_SIGNAL_RATE_SD0, valid ? 0x0400 : 0);
    this.set16(RESULT__FINAL_RANGE_MM_SD0, valid ? Math.round(Math.round(mm) / GAIN) : 0);
    this.regs[GPIO__TIO_HV_STATUS]! &= ~0x01;
  }
}
