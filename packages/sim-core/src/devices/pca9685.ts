import type { I2CDevice } from "../avr/i2c";

/** Default I2C address of the PCA9685 with A5–A0 low (Adafruit and clone boards). */
export const PCA9685_I2C_ADDRESS = 0x40;
/** Internal oscillator, Hz (datasheet: 25 MHz typical). */
export const PCA9685_OSC_HZ = 25_000_000;

const MODE1 = 0x00;
const MODE2 = 0x01;
const LED0 = 0x06;
const ALL_LED = 0xfa;
const PRE_SCALE = 0xfe;
const LAST_LED = 0x45; // LED15_OFF_H
// MODE1 bits.
const RESTART = 0x80;
const AI = 0x20;
const SLEEP = 0x10;
// MODE2 bits.
const INVRT = 0x10;
// Bit 4 of LEDn_ON_H / LEDn_OFF_H: full on / full off.
const FULL = 0x10;

/**
 * An NXP PCA9685 16-channel, 12-bit PWM controller on I2C (the Adafruit 16-channel servo board
 * and its clones), from the NXP datasheet rev. 4:
 *
 * - Registers: MODE1 (0x00, reset 0x11: SLEEP and ALLCALL), MODE2 (0x01, reset 0x04), the four
 *   registers LEDn_ON_L/H, LEDn_OFF_L/H of each channel at 0x06 + 4n, ALL_LED_ON/OFF at
 *   0xFA–0xFD (write-only, they set every channel; they read 0), and PRE_SCALE at 0xFE
 *   (reset 0x1E, ~200 Hz).
 * - Period: each PWM cycle counts 4096 ticks of osc / (PRE_SCALE + 1), so the output frequency
 *   is osc / (4096 · (PRE_SCALE + 1)); PRE_SCALE values below 3 read as 3. PRE_SCALE can only
 *   be written while SLEEP is set (datasheet 7.3.5); other writes are ignored.
 * - A channel goes HIGH at count ON and LOW at count OFF (both 12-bit, wrapping); bit 4 of
 *   ON_H makes it fully on, bit 4 of OFF_H fully off, and full off wins. MODE2 INVRT inverts
 *   the outputs.
 * - Auto-increment (MODE1 AI): the register pointer moves on after each byte read or written,
 *   from LED15_OFF_H (0x45) back to MODE1, and from 0xFF back to MODE1. Without AI it stays.
 * - SLEEP stops the oscillator: every output is off. Setting SLEEP while channels were running
 *   sets RESTART; writing 1 to RESTART clears it (the counts stay, so PWM resumes).
 *
 * Outputs are given as their duty (0–1) and HIGH time per cycle in µs, which is what a servo
 * or a motor driver reads. Known limits: subaddresses, ALLCALL (0x70) and the software reset
 * call (0x06 to address 0x00) are not modelled; the OE pin is taken as tied LOW (outputs on);
 * the oscillator is the datasheet's nominal 25 MHz (real chips vary by a few percent, which is
 * why libraries offer setOscillatorFrequency); output changes take effect at once instead of at
 * the next cycle (or the I2C STOP, MODE2 OCH).
 */
export class Pca9685 implements I2CDevice {
  readonly registers = new Uint8Array(256);
  private pointer = 0;
  private expectPointer = false;
  private readonly listeners: (() => void)[] = [];

  constructor(readonly oscHz = PCA9685_OSC_HZ) {
    this.registers[MODE1] = 0x11;
    this.registers[MODE2] = 0x04;
    this.registers[PRE_SCALE] = 0x1e;
    // LEDn_OFF_H resets to 0x10: every channel starts fully off.
    for (let n = 0; n < 16; n++) this.registers[LED0 + 4 * n + 3] = FULL;
  }

  connect(write: boolean): boolean {
    this.expectPointer = write;
    return true;
  }

  write(byte: number): boolean {
    if (this.expectPointer) {
      this.pointer = byte & 0xff;
      this.expectPointer = false;
      return true;
    }
    this.store(this.pointer, byte & 0xff);
    this.next();
    for (const fn of this.listeners) fn();
    return true;
  }

  read(): number {
    const r = this.pointer;
    // ALL_LED registers read as 0 (datasheet table 4: write only).
    const v = r >= ALL_LED && r < PRE_SCALE ? 0 : this.registers[r]!;
    this.next();
    return v;
  }

  /** Called after every register write. */
  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  private next(): void {
    if (!(this.registers[MODE1]! & AI)) return;
    this.pointer = this.pointer === LAST_LED || this.pointer === 0xff ? 0 : this.pointer + 1;
  }

  private store(r: number, v: number): void {
    if (r === MODE1) {
      const old = this.registers[MODE1]!;
      // RESTART: writing 1 clears it; writing 0 leaves it. It sets on entering sleep with
      // channels running.
      let restart = old & RESTART && !(v & RESTART) ? RESTART : 0;
      if (v & SLEEP && !(old & SLEEP) && this.running()) restart = RESTART;
      this.registers[MODE1] = (v & ~RESTART) | restart;
      return;
    }
    if (r === PRE_SCALE) {
      if (this.registers[MODE1]! & SLEEP) this.registers[PRE_SCALE] = v;
      return;
    }
    if (r >= ALL_LED && r < PRE_SCALE) {
      for (let n = 0; n < 16; n++) this.registers[LED0 + 4 * n + (r - ALL_LED)] = v;
      return;
    }
    if (r <= LAST_LED) this.registers[r] = v;
  }

  private running(): boolean {
    for (let n = 0; n < 16; n++) if (this.duty(n) > 0) return true;
    return false;
  }

  get sleeping(): boolean {
    return (this.registers[MODE1]! & SLEEP) !== 0;
  }

  get prescale(): number {
    return Math.max(3, this.registers[PRE_SCALE]!);
  }

  /** Output frequency in Hz. */
  get frequency(): number {
    return this.oscHz / (4096 * (this.prescale + 1));
  }

  /** ON and OFF counts of channel `n` with their full-on / full-off bits. */
  channel(n: number): { on: number; off: number; fullOn: boolean; fullOff: boolean } {
    const base = LED0 + 4 * n;
    const reg = this.registers;
    return {
      on: reg[base]! | ((reg[base + 1]! & 0x0f) << 8),
      off: reg[base + 2]! | ((reg[base + 3]! & 0x0f) << 8),
      fullOn: (reg[base + 1]! & FULL) !== 0,
      fullOff: (reg[base + 3]! & FULL) !== 0,
    };
  }

  /** Fraction of each cycle channel `n`'s output is HIGH, 0–1 (0 while asleep). */
  duty(n: number): number {
    if (n < 0 || n > 15 || this.sleeping) return 0;
    const c = this.channel(n);
    let d = c.fullOff ? 0 : c.fullOn ? 1 : ((c.off - c.on + 4096) % 4096) / 4096;
    // ON = OFF: the output never changes and stays LOW.
    if (!c.fullOff && !c.fullOn && c.on === c.off) d = 0;
    return this.registers[MODE2]! & INVRT ? 1 - d : d;
  }

  /** HIGH time of channel `n` per cycle in µs: the pulse width a servo on it sees. */
  pulseUs(n: number): number {
    return (this.duty(n) * 1e6) / this.frequency;
  }
}
