import type { I2CDevice } from "../avr/i2c";
import type { ModelRunner } from "./runner";

/** 7-bit I2C address (fixed). */
export const TCS34725_I2C_ADDRESS = 0x29;

const ENABLE = 0x00;
const ATIME = 0x01;
const CONTROL = 0x0f;
const ID = 0x12;
const STATUS = 0x13;
const CDATAL = 0x14;
/** ID register: 0x44 for the TCS34721/TCS34725 (datasheet, register 0x12). */
const CHIP_ID = 0x44;
const PON = 0x01;
const AEN = 0x02;
/** Gain for AGAIN bits 1:0 of CONTROL. */
const GAIN = [1, 4, 16, 60];
/** One integration cycle, ms (datasheet: 2.4 ms per ATIME step). */
const CYCLE_MS = 2.4;
/**
 * Counts per integration cycle at gain 1 from a white surface under normal room light, per
 * channel. With the datasheet's irradiance responsivity this is about 400 lux of daylight.
 */
const COUNTS_PER_CYCLE = 14;

/**
 * An ams TCS34725 RGB colour sensor (module with its white LED) on I2C at 0x29, from its
 * datasheet. Commands set bit 7 of the first byte (COMMAND), with the register address in bits
 * 4:0; reads then stream registers from that address. ENABLE (0x00) PON bit 0 powers the
 * oscillator, AEN bit 1 runs the RGBC ADC; ATIME (0x01) sets the integration time to
 * 2.4 ms × (256 − ATIME); CONTROL (0x0F) the gain 1×, 4×, 16× or 60×; ID (0x12) reads 0x44;
 * STATUS (0x13) bit 0 (AVALID) is set once an integration finishes; 0x14–0x1B hold the clear,
 * red, green and blue counts, 16 bits each, low byte first. Counts saturate at
 * min(65535, 1024 × (256 − ATIME)).
 *
 * The colour seen is `r`, `g`, `b` (0–255, the surface's reflectance per channel) lit at
 * `brightness` (1 = the module's LED on a surface 3 mm away). The clear channel sees all three.
 *
 * Known limits: the spectral response is three flat bands (no IR, no overlap between channels);
 * the wait timer (WEN, WTIME), interrupts and thresholds are not modelled; the auto-increment and
 * repeated-byte command types both auto-increment.
 */
export class Tcs34725 implements I2CDevice {
  r = 255;
  g = 255;
  b = 255;
  brightness = 1;
  private readonly regs = new Uint8Array(32);
  private pointer = 0;
  private first = false;
  /** When the ADC was last enabled, ms. */
  private startedAt = 0;

  constructor(private readonly runner: ModelRunner) {
    this.regs[ATIME] = 0xff;
    this.regs[ID] = CHIP_ID;
  }

  /** Integration time in ms for the current ATIME. */
  get integrationMs(): number {
    return CYCLE_MS * (256 - this.regs[ATIME]!);
  }

  connect(write: boolean): boolean {
    this.first = write;
    return true;
  }

  write(byte: number): boolean {
    if (this.first) {
      this.first = false;
      if (byte & 0x80) this.pointer = byte & 0x1f; // special functions (type 11) are ignored
      return true;
    }
    const reg = this.pointer;
    if (reg === ENABLE) {
      const was = this.regs[ENABLE]! & (PON | AEN);
      this.regs[ENABLE] = byte & 0x5b;
      if ((byte & (PON | AEN)) === (PON | AEN) && was !== (PON | AEN)) {
        this.startedAt = this.runner.millis;
        this.regs[STATUS] = 0;
      }
    } else if (reg !== ID && reg !== STATUS && reg < CDATAL) this.regs[reg] = byte;
    this.pointer = (reg + 1) & 0x1f;
    return true;
  }

  read(): number {
    if (this.pointer === STATUS || this.pointer === CDATAL) this.sample();
    const v = this.regs[this.pointer]!;
    this.pointer = (this.pointer + 1) & 0x1f;
    return v;
  }

  /** Counts for one channel of reflectance `v` (0–255). */
  private counts(v: number): number {
    const cycles = 256 - this.regs[ATIME]!;
    const gain = GAIN[this.regs[CONTROL]! & 3]!;
    const max = Math.min(65535, 1024 * cycles);
    const light = Math.max(0, this.brightness) * (Math.max(0, Math.min(255, v)) / 255);
    return Math.min(max, Math.round(light * COUNTS_PER_CYCLE * gain * cycles));
  }

  private sample(): void {
    const on = (this.regs[ENABLE]! & (PON | AEN)) === (PON | AEN);
    if (!on || this.runner.millis - this.startedAt < this.integrationMs) return;
    const red = this.counts(this.r);
    const green = this.counts(this.g);
    const blue = this.counts(this.b);
    const clear = Math.min(
      Math.min(65535, 1024 * (256 - this.regs[ATIME]!)),
      Math.round((red + green + blue) * 0.9),
    );
    [clear, red, green, blue].forEach((c, i) => {
      this.regs[CDATAL + 2 * i] = c & 0xff;
      this.regs[CDATAL + 2 * i + 1] = c >> 8;
    });
    this.regs[STATUS]! |= 0x01;
  }
}

/** "#rrggbb" to its channels; anything else is mid grey. */
export function hexColor(hex: string): { r: number; g: number; b: number } {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return { r: 128, g: 128, b: 128 };
  return { r: parseInt(m[1]!, 16), g: parseInt(m[2]!, 16), b: parseInt(m[3]!, 16) };
}
