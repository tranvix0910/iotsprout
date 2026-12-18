import type { I2CDevice } from "../avr/i2c";
import type { ModelRunner } from "./runner";

/** 7-bit I2C address at power-up (datasheet 3.1: 0x52 as an 8-bit write address). */
export const VL53L0X_I2C_ADDRESS = 0x29;

// Registers from the VL53L0X datasheet (DocID029104) and the ST API register map.
const SYSRANGE_START = 0x00;
const SYSTEM_INTERRUPT_CLEAR = 0x0b;
const RESULT_INTERRUPT_STATUS = 0x13;
const RESULT_RANGE_STATUS = 0x14;
const IDENTIFICATION_MODEL_ID = 0xc0;
const IDENTIFICATION_REVISION_ID = 0xc2;
const OSC_CALIBRATE_VAL = 0xf8;
const MODEL_ID = 0xee;
const REVISION_ID = 0x10;
/** The ST API's "stop variable" (register 0x91 on page 1); any constant works. */
const STOP_VARIABLE = 0x3c;
/** Reference SPAD info (register 0x92 on page 7): 5 non-aperture SPADs, as on ST's samples. */
const SPAD_INFO = 0x05;

/** Default timing budget, ms (datasheet 2.4: 33 ms default, 20 ms fast, 200 ms accurate). */
export const VL53L0X_BUDGET_MS = 33;

/**
 * Range status in RESULT_RANGE_STATUS bits 6:3 (ST API: 11 = range valid, 0 = no update/none).
 * Out of range the chip reports a phase failure and the 8190/8191 mm "no target" value.
 */
const STATUS_VALID = 11;
const STATUS_PHASE_FAIL = 4;
const NO_TARGET_MM = 8190;

/**
 * An ST VL53L0X time-of-flight ranging sensor (GY-VL53L0XV2 module) on I2C. Ranging works as
 * the datasheet and ST's API describe: writing SYSRANGE_START (0x00) bit 0 starts a single
 * measurement (the bit clears when it is taken), 0x02 starts back-to-back ranging and 0x04
 * timed ranging; RESULT_INTERRUPT_STATUS (0x13) bits 2:0 become 4 ("new sample ready") one
 * timing budget later, and the range in mm is read from RESULT_RANGE_STATUS + 10 (0x1E, 16 bits,
 * MSB first) until SYSTEM_INTERRUPT_CLEAR (0x0B) is written. Writes to other registers are kept
 * so that read-modify-write sequences read back what was written. Register 0xFF selects a page:
 * the calibration registers ST's API reads on pages 1 and 7 (0x91, 0x83, 0x92) answer as on a
 * factory-calibrated module.
 *
 * Range: 30 mm to 2000 mm in the default mode (datasheet 2.4, white target indoors). Closer or
 * farther the chip reports a phase failure and 8190 mm.
 *
 * Known limits: no I2C address change (0x8A), no GPIO1 interrupt pin, no ambient light or signal
 * rate model (`distance` alone sets the reading), and the timing budget stays 33 ms whatever the
 * sketch writes to the timeout registers.
 */
export class Vl53l0x implements I2CDevice {
  /** Distance to the target in mm (the sandbox sets it from a raycast). */
  distance = 500;
  /** Gaussian noise added to each reading, mm (1 sigma); 0 gives exact readings. */
  noise = 0;
  /** Supplies the noise (a seeded generator in the sandbox). */
  random: () => number = Math.random;
  private readonly regs = new Uint8Array(256);
  private page = 0;
  private pointer = 0;
  private first = false;
  /** Simulated ms at which the running measurement ends. */
  private readyAt: number | undefined;
  private mode: "single" | "continuous" | undefined;
  private range = 0;

  constructor(private readonly runner: ModelRunner) {
    this.regs[IDENTIFICATION_MODEL_ID] = MODEL_ID;
    this.regs[IDENTIFICATION_REVISION_ID] = REVISION_ID;
    this.regs[OSC_CALIBRATE_VAL] = 0;
    this.regs[OSC_CALIBRATE_VAL + 1] = 0x10;
  }

  connect(write: boolean): boolean {
    this.first = write;
    return true;
  }

  write(byte: number): boolean {
    if (this.first) {
      this.first = false;
      this.pointer = byte;
      return true;
    }
    this.store(this.pointer, byte);
    this.pointer = (this.pointer + 1) & 0xff;
    return true;
  }

  read(): number {
    const v = this.load(this.pointer);
    this.pointer = (this.pointer + 1) & 0xff;
    return v;
  }

  private store(reg: number, value: number): void {
    if (reg === 0xff) {
      this.page = value;
      return;
    }
    // Pages 1–7 hold factory data; writes there (0x83 strobe, 0x94 select) need no state.
    if (this.page !== 0) return;
    if (reg === SYSRANGE_START) return this.start(value);
    if (reg === SYSTEM_INTERRUPT_CLEAR) {
      this.regs[RESULT_INTERRUPT_STATUS] = 0;
      if (this.mode === "continuous") this.schedule();
      return;
    }
    if (reg === IDENTIFICATION_MODEL_ID || reg === IDENTIFICATION_REVISION_ID) return;
    this.regs[reg] = value;
  }

  private load(reg: number): number {
    this.update();
    if (this.page !== 0) {
      if (reg === 0x91) return STOP_VARIABLE;
      if (reg === 0x92) return SPAD_INFO;
      if (reg === 0x83) return 1; // the read strobe: factory data is always ready
      return 0;
    }
    if (reg === SYSRANGE_START) return this.mode === "single" && this.readyAt !== undefined ? 1 : 0;
    if (reg === RESULT_RANGE_STATUS) return this.regs[reg]!;
    if (reg === RESULT_RANGE_STATUS + 10) return this.range >> 8;
    if (reg === RESULT_RANGE_STATUS + 11) return this.range & 0xff;
    return this.regs[reg]!;
  }

  private start(value: number): void {
    if (value & 0x02 || value & 0x04) this.mode = "continuous";
    else if (value & 0x01) this.mode = "single";
    else {
      this.mode = undefined;
      this.readyAt = undefined;
      return;
    }
    this.schedule();
  }

  private schedule(): void {
    this.readyAt = this.runner.millis + VL53L0X_BUDGET_MS;
  }

  /** Finishes the measurement once its timing budget has passed. */
  private update(): void {
    if (this.readyAt === undefined || this.runner.millis < this.readyAt) return;
    this.readyAt = undefined;
    if (this.mode === "single") this.mode = undefined;
    const mm = this.distance + this.noise * gaussian(this.random);
    const valid = mm >= 30 && mm <= 2000;
    this.range = valid ? Math.round(mm) : NO_TARGET_MM;
    this.regs[RESULT_RANGE_STATUS] = (valid ? STATUS_VALID : STATUS_PHASE_FAIL) << 3;
    this.regs[RESULT_INTERRUPT_STATUS] = 0x04;
  }
}

/** A standard normal sample from a uniform source (Box-Muller). */
export function gaussian(random: () => number): number {
  const u = 1 - random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}
