import type { I2CDevice } from "../avr/i2c";
import type { ModelRunner } from "./runner";

/*
 * Magnetometers used as robot compasses. Both take the magnetic field in the chip's own frame,
 * in microtesla (1 gauss = 100 µT): `fieldX`, `fieldY`, `fieldZ`. The modules' printed axes are
 * X forward, Y to the left and Z up, so with the board flat and X pointing at magnetic north
 * the reading is (B_h, 0, −B_v) and heading = atan2(Y, X) runs clockwise from north.
 */

/** A typical mid-latitude Earth field: horizontal and downward components, µT. */
export const EARTH_FIELD = { horizontal: 20, down: 45 };

/** Field components in the chip frame for a board lying flat at `heading` (° clockwise from north). */
export function fieldForHeading(
  heading: number,
  field = EARTH_FIELD,
): { x: number; y: number; z: number } {
  const h = (heading * Math.PI) / 180;
  return {
    x: field.horizontal * Math.cos(h),
    y: field.horizontal * Math.sin(h),
    z: -field.down,
  };
}

interface Field {
  fieldX: number;
  fieldY: number;
  fieldZ: number;
}

const int16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));

/** 7-bit I2C address of the QMC5883L (fixed). */
export const QMC5883L_I2C_ADDRESS = 0x0d;
const QMC_STATUS = 0x06;
const QMC_TEMP = 0x07;
const QMC_CONTROL1 = 0x09;
const QMC_CONTROL2 = 0x0a;
const QMC_CHIP_ID = 0x0d;
/** Output data rates for ODR bits 3:2, Hz. */
const QMC_ODR = [10, 50, 100, 200];
/** Sensitivity for RNG bits 5:4 (±2 G, ±8 G), LSB per gauss. */
const QMC_LSB_PER_GAUSS = [12000, 3000];

/**
 * A QST QMC5883L 3-axis magnetometer (GY-271 module) on I2C at 0x0D, from the QMC5883L
 * datasheet (rev C). Registers 0x00–0x05 hold X, Y and Z as 16-bit two's complement,
 * LSB first; 0x06 is the status (DRDY bit 0, OVL bit 1, DOR bit 2); 0x07–0x08 the temperature;
 * 0x09 control 1 (MODE bits 1:0, 01 = continuous; ODR bits 3:2 = 10/50/100/200 Hz; RNG bits 5:4 =
 * ±2 G or ±8 G); 0x0A control 2 (SOFT_RST bit 7, ROL_PNT bit 6); 0x0B the SET/RESET period;
 * 0x0D the chip ID 0xFF. In continuous mode a new sample is taken every 1/ODR and sets DRDY;
 * reading a data register clears it. The pointer auto-increments; with ROL_PNT it rolls from
 * 0x06 back to 0x00.
 *
 * Known limits: oversampling (OSR) and the INT pin are accepted but not modelled; there is no
 * noise and no hard- or soft-iron distortion unless the sandbox adds it to the field.
 */
export class Qmc5883l implements I2CDevice, Field {
  fieldX = EARTH_FIELD.horizontal;
  fieldY = 0;
  fieldZ = -EARTH_FIELD.down;
  temperature = 25;
  private readonly regs = new Uint8Array(16);
  private pointer = 0;
  private first = false;
  private sampledAt = -Infinity;

  constructor(private readonly runner: ModelRunner) {
    this.reset();
  }

  /** Sets the field for a board lying flat at `heading` ° from magnetic north. */
  set heading(deg: number) {
    const f = fieldForHeading(deg);
    [this.fieldX, this.fieldY, this.fieldZ] = [f.x, f.y, f.z];
  }

  private reset(): void {
    this.regs.fill(0);
    this.regs[QMC_CHIP_ID] = 0xff;
    this.sampledAt = -Infinity;
  }

  connect(write: boolean): boolean {
    this.first = write;
    return true;
  }

  write(byte: number): boolean {
    if (this.first) {
      this.first = false;
      this.pointer = byte & 0x0f;
      return true;
    }
    const reg = this.pointer;
    if (reg === QMC_CONTROL2 && byte & 0x80) this.reset();
    else if (reg === QMC_CONTROL1 || reg === QMC_CONTROL2 || reg === 0x0b) this.regs[reg] = byte;
    this.pointer = (this.pointer + 1) & 0x0f;
    return true;
  }

  read(): number {
    this.update();
    const reg = this.pointer;
    const v = this.regs[reg]!;
    if (reg <= 0x05) this.regs[QMC_STATUS]! &= ~0x01; // reading data clears DRDY
    const roll = (this.regs[QMC_CONTROL2]! & 0x40) !== 0;
    this.pointer = roll && reg === QMC_STATUS ? 0 : (reg + 1) & 0x0f;
    return v;
  }

  private update(): void {
    const c1 = this.regs[QMC_CONTROL1]!;
    if ((c1 & 0x03) !== 0x01) return; // standby
    const period = 1000 / QMC_ODR[(c1 >> 2) & 3]!;
    if (this.runner.millis - this.sampledAt < period) return;
    const skipped = (this.regs[QMC_STATUS]! & 0x01) !== 0;
    this.sampledAt = this.runner.millis;
    const lsb = QMC_LSB_PER_GAUSS[(c1 >> 4) & 1] ?? 12000;
    let overflow = false;
    [this.fieldX, this.fieldY, this.fieldZ].forEach((f, i) => {
      const raw = (f / 100) * lsb;
      if (Math.abs(raw) > 32767) overflow = true;
      const v = int16(raw) & 0xffff;
      this.regs[2 * i] = v & 0xff;
      this.regs[2 * i + 1] = v >> 8;
    });
    const t = int16(this.temperature * 100) & 0xffff;
    this.regs[QMC_TEMP] = t & 0xff;
    this.regs[QMC_TEMP + 1] = t >> 8;
    this.regs[QMC_STATUS] = 0x01 | (overflow ? 0x02 : 0) | (skipped ? 0x04 : 0);
  }
}

/** 7-bit I2C address of the HMC5883L (fixed). */
export const HMC5883L_I2C_ADDRESS = 0x1e;
const HMC_CONFIG_B = 0x01;
const HMC_MODE = 0x02;
const HMC_STATUS = 0x09;
/** Gain for GN bits 7:5 of configuration register B, LSB per gauss. */
const HMC_LSB_PER_GAUSS = [1370, 1090, 820, 660, 440, 390, 330, 230];
/** Output data rates for DO bits 4:2 of configuration register A, Hz. */
const HMC_ODR = [0.75, 1.5, 3, 7.5, 15, 30, 75, 75];
/** Time of one measurement, ms (datasheet: single measurement mode, about 6 ms). */
const HMC_MEASURE_MS = 6;

/**
 * A Honeywell HMC5883L 3-axis magnetometer (GY-273 module) on I2C at 0x1E, from its datasheet.
 * Registers: 0 configuration A (DO bits 4:2 set the continuous output rate, 15 Hz default),
 * 1 configuration B (GN bits 7:5 set the gain, 1090 LSB/G default), 2 mode (0 continuous,
 * 1 single measurement, then idle), 3–8 data in the order X, Z, Y, each 16-bit MSB first,
 * 9 status (RDY bit 0), 10–12 identification "H43". Output is −2048…2047; an axis that
 * overflows reads −4096. The pointer auto-increments, wraps from 8 back to 3 for repeated data
 * reads and from 12 to 0.
 *
 * Known limits: measurement averaging (MA bits), self-test bias and the DRDY pin are not
 * modelled; LOCK in the status register stays 0.
 */
export class Hmc5883l implements I2CDevice, Field {
  fieldX = EARTH_FIELD.horizontal;
  fieldY = 0;
  fieldZ = -EARTH_FIELD.down;
  private readonly regs = new Uint8Array(13);
  private pointer = 0;
  private first = false;
  private measuredAt = -Infinity;
  /** When the running single measurement ends, ms. */
  private singleAt: number | undefined;

  constructor(private readonly runner: ModelRunner) {
    this.regs.set([0x10, 0x20, 0x01]);
    this.regs.set([0x48, 0x34, 0x33], 10);
    this.singleAt = runner.millis + HMC_MEASURE_MS; // power-up mode is single measurement
  }

  set heading(deg: number) {
    const f = fieldForHeading(deg);
    [this.fieldX, this.fieldY, this.fieldZ] = [f.x, f.y, f.z];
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
    const reg = this.pointer;
    if (reg <= HMC_MODE) this.regs[reg] = byte;
    if (reg === HMC_MODE) {
      const md = byte & 0x03;
      this.singleAt = md === 1 ? this.runner.millis + HMC_MEASURE_MS : undefined;
      this.regs[HMC_STATUS] = 0;
      if (md === 0) this.measuredAt = -Infinity;
    }
    this.pointer = this.next(reg);
    return true;
  }

  read(): number {
    this.update();
    const reg = this.pointer;
    const v = this.regs[reg] ?? 0;
    this.pointer = this.next(reg);
    return v;
  }

  private next(reg: number): number {
    if (reg === 8) return 3;
    return reg >= 12 ? 0 : reg + 1;
  }

  private update(): void {
    const now = this.runner.millis;
    const md = this.regs[HMC_MODE]! & 0x03;
    if (this.singleAt !== undefined && now >= this.singleAt) {
      this.singleAt = undefined;
      this.measure();
      this.regs[HMC_MODE] = (this.regs[HMC_MODE]! & ~0x03) | 0x03; // back to idle
    } else if (md === 0) {
      const period = 1000 / HMC_ODR[(this.regs[0]! >> 2) & 7]!;
      if (now - this.measuredAt >= period) {
        this.measuredAt = now;
        this.measure();
      }
    }
  }

  private measure(): void {
    const lsb = HMC_LSB_PER_GAUSS[(this.regs[HMC_CONFIG_B]! >> 5) & 7]!;
    const out = (f: number) => {
      const raw = Math.round((f / 100) * lsb);
      return raw < -2048 || raw > 2047 ? -4096 : raw;
    };
    [this.fieldX, this.fieldZ, this.fieldY].forEach((f, i) => {
      const v = out(f) & 0xffff;
      this.regs[3 + 2 * i] = v >> 8;
      this.regs[4 + 2 * i] = v & 0xff;
    });
    this.regs[HMC_STATUS] = 0x01;
  }
}
