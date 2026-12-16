import type { I2CDevice } from "../avr/i2c";

/** I2C address with SDO tied to GND; 0x77 with SDO tied to VDDIO. */
export const BMP280_I2C_ADDRESS = 0x76;
export const BMP280_I2C_ADDRESS_ALT = 0x77;

/** Anything with a simulated clock in milliseconds (AvrRunner, PicoRunner). */
export interface SimClock {
  readonly millis: number;
}

/** Trimming parameters dig_T1…dig_P9, in register order (0x88–0x9F). */
export interface Bmp280Trim {
  T1: number;
  T2: number;
  T3: number;
  P1: number;
  P2: number;
  P3: number;
  P4: number;
  P5: number;
  P6: number;
  P7: number;
  P8: number;
  P9: number;
}

/** The example trimming values from the datasheet (BST-BMP280-DS001, section 3.12). */
export const BMP280_DATASHEET_TRIM: Bmp280Trim = {
  T1: 27504,
  T2: 26435,
  T3: -1000,
  P1: 36477,
  P2: -10685,
  P3: 3024,
  P4: 2855,
  P5: 140,
  P6: -7,
  P7: 15500,
  P8: -14600,
  P9: 6000,
};

const CHIP_ID = 0x58;
const REG_CALIB = 0x88;
const REG_ID = 0xd0;
const REG_RESET = 0xe0;
const REG_STATUS = 0xf3;
const REG_CTRL = 0xf4;
const REG_CONFIG = 0xf5;
const REG_DATA = 0xf7;
const SKIPPED = 0x80000; // output of a skipped or not yet run measurement
/** t_standby in ms for config bits 7:5 (datasheet table 11). */
const STANDBY_MS = [0.5, 62.5, 125, 250, 500, 1000, 2000, 4000];
/** Oversampling factor for osrs codes 0–7 (5–7 also mean x16). */
const OVERSAMPLING = [0, 1, 2, 4, 8, 16, 16, 16];

/** Datasheet 3.11.3, 32-bit integer temperature compensation. */
export function bmp280Temperature(adcT: number, c: Bmp280Trim): { centi: number; tFine: number } {
  const var1 = (((adcT >> 3) - (c.T1 << 1)) * c.T2) >> 11;
  const d = (adcT >> 4) - c.T1;
  const var2 = (((Math.trunc((d * d) / 4096) | 0) * c.T3) >> 14) | 0;
  const tFine = var1 + var2;
  return { centi: (tFine * 5 + 128) >> 8, tFine };
}

/** Datasheet 3.11.3, 64-bit integer pressure compensation; Pa in Q24.8 (divide by 256). */
export function bmp280Pressure(adcP: number, tFine: number, c: Bmp280Trim): number {
  const B = BigInt;
  let var1 = B(tFine) - 128000n;
  let var2 = var1 * var1 * B(c.P6);
  var2 += (var1 * B(c.P5)) << 17n;
  var2 += B(c.P4) << 35n;
  var1 = ((var1 * var1 * B(c.P3)) >> 8n) + ((var1 * B(c.P2)) << 12n);
  var1 = (((1n << 47n) + var1) * B(c.P1)) >> 33n;
  if (var1 === 0n) return 0;
  let p = 1048576n - B(adcP);
  p = (((p << 31n) - var2) * 3125n) / var1;
  var1 = (B(c.P9) * (p >> 13n) * (p >> 13n)) >> 25n;
  var2 = (B(c.P8) * p) >> 19n;
  p = ((p + var1 + var2) >> 8n) + (B(c.P7) << 4n);
  return Number(p);
}

/** Search the quantized 20-bit ADC range for the code whose output is closest to `target`. */
function invert(step: number, f: (adc: number) => number, target: number, rising: boolean): number {
  let lo = 0;
  let hi = (1 << 20) / step - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const v = f(mid * step);
    if (rising ? v < target : v > target) lo = mid + 1;
    else hi = mid;
  }
  const best = [lo - 1, lo].filter((k) => k >= 0);
  best.sort((a, b) => Math.abs(f(a * step) - target) - Math.abs(f(b * step) - target));
  return best[0]! * step;
}

/**
 * A Bosch BMP280 pressure and temperature sensor on I2C. Registers follow the datasheet: chip
 * ID 0x58 at 0xD0, soft reset (0xB6 to 0xE0), status (measuring bit 3), ctrl_meas (osrs_t,
 * osrs_p, mode), config (t_sb, filter) and 20-bit raw data at 0xF7–0xFC, with the datasheet's
 * example trimming values at 0x88. Set `temperature` (°C) and `pressure` (Pa); each measurement
 * stores the raw ADC codes that the datasheet's compensation turns back into those values,
 * rounded to the resolution of the chosen oversampling (16 bits at x1 up to 20 bits at x16).
 * Sleep, forced and normal modes run with the typical measurement time of section 3.8.1 and the
 * standby time of table 11.
 * shortcut: the IIR filter setting is stored but not applied, which only matters while the
 * inputs change; SPI mode is not modelled.
 */
export class Bmp280 implements I2CDevice {
  readonly trim: Bmp280Trim = BMP280_DATASHEET_TRIM;
  private temp = 20;
  private press = 101325;
  private ctrl = 0;
  private config = 0;
  private rawT = SKIPPED;
  private rawP = SKIPPED;
  private modeStart = 0;
  private completed = 0;
  private pointer = 0;
  private expectPointer = false;
  private pendingReg: number | undefined;
  private readonly calib = new Uint8Array(24);

  constructor(private readonly clock: SimClock) {
    const t = this.trim;
    const words = [t.T1, t.T2, t.T3, t.P1, t.P2, t.P3, t.P4, t.P5, t.P6, t.P7, t.P8, t.P9];
    words.forEach((w, i) => {
      this.calib[2 * i] = w & 0xff;
      this.calib[2 * i + 1] = (w >> 8) & 0xff;
    });
  }

  /** Ambient temperature in °C, within the operating range −40…85 °C. */
  get temperature(): number {
    return this.temp;
  }
  set temperature(v: number) {
    this.sync();
    this.temp = Math.min(85, Math.max(-40, v));
  }

  /** Ambient pressure in Pa, within the operating range 300…1100 hPa. */
  get pressure(): number {
    return this.press;
  }
  set pressure(v: number) {
    this.sync();
    this.press = Math.min(110000, Math.max(30000, v));
  }

  connect(write: boolean): boolean {
    this.sync();
    this.expectPointer = write;
    this.pendingReg = undefined;
    return true;
  }

  // Writes are (register, value) pairs; there is no auto-increment on write (section 5.2.1).
  write(byte: number): boolean {
    if (this.expectPointer) {
      this.expectPointer = false;
      this.pointer = byte;
      this.pendingReg = byte;
      return true;
    }
    if (this.pendingReg === undefined) {
      this.pendingReg = byte;
      this.pointer = byte;
      return true;
    }
    this.writeRegister(this.pendingReg, byte);
    this.pendingReg = undefined;
    return true;
  }

  stop(): void {
    this.pendingReg = undefined;
  }

  read(): number {
    const value = this.readRegister(this.pointer);
    this.pointer = (this.pointer + 1) & 0xff;
    return value;
  }

  private get mode(): number {
    return this.ctrl & 0x03;
  }

  /** Typical measurement time in ms: 1 + 2·T_os + (2·P_os + 0.5 when pressure is enabled). */
  private get measureMs(): number {
    const tOs = OVERSAMPLING[(this.ctrl >> 5) & 7]!;
    const pOs = OVERSAMPLING[(this.ctrl >> 2) & 7]!;
    return 1 + 2 * tOs + (pOs ? 2 * pOs + 0.5 : 0);
  }

  private writeRegister(reg: number, value: number): void {
    this.sync();
    if (reg === REG_RESET && value === 0xb6) {
      this.ctrl = 0;
      this.config = 0;
      this.rawT = SKIPPED;
      this.rawP = SKIPPED;
    } else if (reg === REG_CTRL) {
      this.ctrl = value;
      this.modeStart = this.clock.millis;
      this.completed = 0;
    } else if (reg === REG_CONFIG) this.config = value;
  }

  private readRegister(reg: number): number {
    if (reg >= REG_CALIB && reg < REG_CALIB + 24) return this.calib[reg - REG_CALIB]!;
    const raw = [this.rawP, this.rawT];
    switch (reg) {
      case REG_ID:
        return CHIP_ID;
      case REG_STATUS:
        return this.measuring() ? 0x08 : 0;
      case REG_CTRL:
        return this.ctrl;
      case REG_CONFIG:
        return this.config;
    }
    if (reg >= REG_DATA && reg < REG_DATA + 6) {
      const value = raw[Math.floor((reg - REG_DATA) / 3)]!;
      const i = (reg - REG_DATA) % 3;
      return i === 0 ? value >> 12 : i === 1 ? (value >> 4) & 0xff : (value & 0x0f) << 4;
    }
    return 0;
  }

  private measuring(): boolean {
    const elapsed = this.clock.millis - this.modeStart;
    if (this.mode === 0) return false;
    if (this.mode !== 3) return elapsed < this.measureMs;
    const cycle = this.measureMs + STANDBY_MS[this.config >> 5]!;
    return elapsed % cycle < this.measureMs;
  }

  /** Store the results of measurements finished since the last call. */
  private sync(): void {
    if (this.mode === 0) return;
    const elapsed = this.clock.millis - this.modeStart;
    const tm = this.measureMs;
    if (elapsed < tm) return;
    if (this.mode !== 3) {
      this.measure();
      this.ctrl &= ~0x03; // forced mode returns to sleep
      return;
    }
    const done = Math.floor((elapsed - tm) / (tm + STANDBY_MS[this.config >> 5]!)) + 1;
    if (done > this.completed) {
      this.completed = done;
      this.measure();
    }
  }

  private measure(): void {
    const tOs = OVERSAMPLING[(this.ctrl >> 5) & 7]!;
    const pOs = OVERSAMPLING[(this.ctrl >> 2) & 7]!;
    // Resolution is 16 bits at x1 and one bit more per doubling (datasheet tables 5 and 6).
    const step = (os: number) => 16 / os;
    const trim = this.trim;
    const tFine = (adc: number) => bmp280Temperature(adc, trim).tFine;
    if (!tOs) {
      // Pressure compensation needs t_fine; without a temperature result the chip skips both.
      this.rawT = SKIPPED;
      this.rawP = SKIPPED;
      return;
    }
    this.rawT = invert(step(tOs), (a) => tFine(a) / 5120, this.temp, true);
    const fine = tFine(this.rawT);
    this.rawP = pOs
      ? invert(step(pOs), (a) => bmp280Pressure(a, fine, trim) / 256, this.press, false)
      : SKIPPED;
  }
}
