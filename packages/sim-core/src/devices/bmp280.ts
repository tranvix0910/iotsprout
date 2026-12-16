import type { SPIDevice } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { I2CDevice } from "../avr/i2c";
import type { ArduinoPin } from "../avr/pins";

/** I2C address with SDO tied low (the purple GY-BMP280 boards); 0x77 with SDO high. */
export const BMP280_I2C_ADDRESS = 0x76;
export const BMP280_CHIP_ID = 0x58;

const CALIB = 0x88;
const ID = 0xd0;
const RESET = 0xe0;
const STATUS = 0xf3;
const CTRL_MEAS = 0xf4;
const CONFIG = 0xf5;
const PRESS_MSB = 0xf7;

/**
 * Trimming parameters dig_T1…dig_P9: the worked example of the BMP280 datasheet (section 3.12),
 * which is a real sensor's calibration.
 */
export const BMP280_TRIM = {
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
} as const;
const T = BMP280_TRIM;

/** Datasheet 3.11.3 bmp280_compensate_T_int32: t_fine and the temperature in 0.01 °C. */
export function compensateT(adcT: number): { tFine: number; centi: number } {
  const var1 = ((((adcT >> 3) - (T.T1 << 1)) * T.T2) >> 11) | 0;
  const d = (adcT >> 4) - T.T1;
  const var2 = (((((d * d) >> 12) | 0) * T.T3) >> 14) | 0;
  const tFine = (var1 + var2) | 0;
  return { tFine, centi: (tFine * 5 + 128) >> 8 };
}

/** Datasheet 3.11.3 bmp280_compensate_P_int64: pressure in Pa as Q24.8 (Pa × 256). */
export function compensateP(adcP: number, tFine: number): number {
  const b = BigInt;
  let var1 = b(tFine) - 128000n;
  let var2 = var1 * var1 * b(T.P6);
  var2 += (var1 * b(T.P5)) << 17n;
  var2 += b(T.P4) << 35n;
  var1 = ((var1 * var1 * b(T.P3)) >> 8n) + ((var1 * b(T.P2)) << 12n);
  var1 = (((1n << 47n) + var1) * b(T.P1)) >> 33n;
  if (var1 === 0n) return 0;
  let p = 1048576n - b(adcP);
  p = (((p << 31n) - var2) * 3125n) / var1;
  var1 = (b(T.P9) * (p >> 13n) * (p >> 13n)) >> 25n;
  var2 = (b(T.P8) * p) >> 19n;
  p = ((p + var1 + var2) >> 8n) + (b(T.P7) << 4n);
  return Number(p);
}

/** The smallest 20-bit reading whose compensated value reaches `target` (`up`: value rises). */
function invert(f: (adc: number) => number, target: number, up: boolean): number {
  let lo = 0;
  let hi = (1 << 20) - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const v = f(mid);
    if (up ? v >= target : v <= target) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Oversampling factor of an osrs_x field (0 = skipped). */
const OVERSAMPLING = [0, 1, 2, 4, 8, 16, 16, 16];
/**
 * Output resolution in bits of an osrs_x field (datasheet tables 4 and 5): 16 bits at ×1, one
 * more per oversampling step, 20 at ×16. The bits below it read as 0.
 */
const BITS = [20, 16, 17, 18, 19, 20, 20, 20];
const cut = (adc: number, bits: number) => adc & ~((1 << (20 - bits)) - 1);
/** Standby time t_sb in ms (datasheet table 11). */
const STANDBY_MS = [0.5, 62.5, 125, 250, 500, 1000, 2000, 4000];
/** Output of a skipped measurement. */
const SKIPPED = 0x80000;

/**
 * A Bosch BMP280 pressure and temperature sensor, on I2C or 4-wire SPI. The registers follow
 * the datasheet: trimming parameters at 0x88–0x9F, id 0xD0 (0x58), soft reset 0xE0 (0xB6),
 * status 0xF3 (measuring bit), ctrl_meas 0xF4 (oversampling and sleep/forced/normal mode),
 * config 0xF5 (standby, filter) and the 20-bit raw pressure and temperature at 0xF7–0xFC.
 * The raw readings are what the datasheet's compensation formulas turn into `temperature` (°C)
 * and `pressure` (hPa). A forced measurement takes t_meas (datasheet 3.8.1) and returns the
 * chip to sleep; normal mode measures every t_meas + t_standby.
 *
 * Each reading has the resolution its oversampling gives (16 bits at ×1 to 20 at ×16).
 *
 * shortcut: the IIR filter is accepted but not applied, and readings carry no noise; add them
 * if a lesson studies noise.
 */
export class Bmp280 implements I2CDevice {
  temperature = 22;
  /** Pressure in hPa. */
  pressure = 1013.25;
  private ctrl = 0;
  private config = 0;
  /** Simulated ms at which the current mode started measuring. */
  private since = 0;
  /** Raw pressure then temperature (20 bits each) of the last finished measurement. */
  private raw: [number, number] = [SKIPPED, SKIPPED];
  private pointer = 0;
  private expectPointer = false;
  private spiWrite: number | undefined;
  private spiRead = false;

  constructor(
    private readonly runner: ModelRunner,
    private readonly csb?: ArduinoPin,
  ) {
    if (csb)
      runner.onArduinoPin((p, high) => {
        if (p === csb && !high) {
          this.spiWrite = undefined;
          this.spiRead = false;
        }
      });
  }

  /** Measurement time t_meas in ms (datasheet 3.8.1, maximum). */
  measureMs(): number {
    const t = OVERSAMPLING[(this.ctrl >> 5) & 7]!;
    const p = OVERSAMPLING[(this.ctrl >> 2) & 7]!;
    return 1.25 + 2.3 * t + (p ? 2.3 * p + 0.575 : 0);
  }

  /**
   * Raw readings for a temperature and pressure, at `bitsT`/`bitsP` resolution (20 by default).
   * Pressure is found from the t_fine of the reported temperature, as the sketch computes it.
   */
  rawFor(temperature: number, pressure: number, bitsT = 20, bitsP = 20): [number, number] {
    const fullT = invert((a) => compensateT(a).centi, Math.round(temperature * 100), true);
    const adcT = cut(fullT, bitsT);
    const { tFine } = compensateT(adcT);
    const adcP = invert((a) => compensateP(a, tFine), Math.round(pressure * 100 * 256), false);
    return [cut(adcP, bitsP), adcT];
  }

  // --- I2C -------------------------------------------------------------------------------------

  connect(write: boolean): boolean {
    this.expectPointer = write;
    return true;
  }

  /** I2C writes come as register/value pairs after the address. */
  write(byte: number): boolean {
    if (this.expectPointer) {
      this.pointer = byte;
      this.expectPointer = false;
    } else {
      this.writeRegister(this.pointer, byte);
      this.expectPointer = true;
    }
    return true;
  }

  read(): number {
    return this.readRegister(this.pointer++ & 0xff);
  }

  stop(): void {
    this.expectPointer = false;
  }

  // --- SPI -------------------------------------------------------------------------------------

  /** One SPI byte. After CSB falls, bit 7 of a control byte selects read (1) or write (0). */
  readonly transfer: SPIDevice = (byte) => {
    if (!this.csb || this.runner.readPin(this.csb) || !this.runner.isOutput(this.csb)) return 0xff;
    if (this.spiRead) return this.readRegister(this.pointer++ & 0xff);
    if (this.spiWrite !== undefined) {
      this.writeRegister(this.spiWrite, byte);
      this.spiWrite = undefined;
      return 0xff;
    }
    // In SPI mode bit 7 of the register address is replaced by the read/write bit.
    if (byte & 0x80) {
      this.pointer = byte;
      this.spiRead = true;
    } else this.spiWrite = byte | 0x80;
    return 0xff;
  };

  // --- Registers -------------------------------------------------------------------------------

  private now(): number {
    return this.runner.millis;
  }

  private writeRegister(reg: number, value: number): void {
    if (reg === RESET && value === 0xb6) {
      this.ctrl = 0;
      this.config = 0;
      this.raw = [SKIPPED, SKIPPED];
    } else if (reg === CTRL_MEAS) {
      this.finish();
      this.ctrl = value;
      this.since = this.now();
    } else if (reg === CONFIG) this.config = value & 0xfd;
  }

  /** Latch the readings of a measurement that has finished by now. */
  private finish(): void {
    const m = this.ctrl & 0x03;
    if (m === 0) return;
    const elapsed = this.now() - this.since;
    const tMeas = this.measureMs();
    if (elapsed < tMeas) return;
    const t = OVERSAMPLING[(this.ctrl >> 5) & 7]!;
    const p = OVERSAMPLING[(this.ctrl >> 2) & 7]!;
    const osrsT = (this.ctrl >> 5) & 7;
    const osrsP = (this.ctrl >> 2) & 7;
    const [adcP, adcT] = this.rawFor(this.temperature, this.pressure, BITS[osrsT], BITS[osrsP]);
    this.raw = [p && t ? adcP : SKIPPED, t ? adcT : SKIPPED];
    if (m !== 3) this.ctrl &= ~0x03; // forced mode: back to sleep
  }

  private measuring(): boolean {
    const m = this.ctrl & 0x03;
    if (m === 0) return false;
    const elapsed = this.now() - this.since;
    const tMeas = this.measureMs();
    if (m !== 3) return elapsed < tMeas;
    const period = tMeas + STANDBY_MS[(this.config >> 5) & 7]!;
    return elapsed % period < tMeas;
  }

  private readRegister(reg: number): number {
    if (reg >= CALIB && reg < CALIB + 24) {
      const values = Object.values(BMP280_TRIM);
      const word = values[(reg - CALIB) >> 1]! & 0xffff;
      return (reg - CALIB) & 1 ? word >> 8 : word & 0xff;
    }
    if (reg === ID) return BMP280_CHIP_ID;
    if (reg === STATUS) return this.measuring() ? 0x08 : 0;
    if (reg === CTRL_MEAS) {
      this.finish();
      return this.ctrl;
    }
    if (reg === CONFIG) return this.config;
    if (reg >= PRESS_MSB && reg < PRESS_MSB + 6) {
      // Each burst (pressure at 0xF7, temperature at 0xFA) reads the newest measurement.
      if (reg === PRESS_MSB || reg === PRESS_MSB + 3) this.finish();
      const value = this.raw[reg < PRESS_MSB + 3 ? 0 : 1];
      const i = (reg - PRESS_MSB) % 3;
      return i === 0 ? (value >> 12) & 0xff : i === 1 ? (value >> 4) & 0xff : (value & 0x0f) << 4;
    }
    return 0;
  }
}
