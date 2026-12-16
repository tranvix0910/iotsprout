import { type AvrRunner, CLOCK_HZ } from "../avr/AvrRunner";
import type { I2CDevice } from "../avr/i2c";
import type { ArduinoPin } from "../avr/pins";

/** Fixed I2C address of the DS3231. */
export const DS3231_I2C_ADDRESS = 0x68;

const REGISTERS = 0x13; // 0x00–0x12; the pointer wraps from 0x12 to 0x00
const CONTROL = 0x0e;
const STATUS = 0x0f;
const AGING = 0x10;
const TEMP_MSB = 0x11;
// Control bits
const CONV = 0x20;
const INTCN = 0x04;
const A2IE = 0x02;
const A1IE = 0x01;
// Status bits
const OSF = 0x80;
const EN32KHZ = 0x08;
const BSY = 0x04;
const A2F = 0x02;
const A1F = 0x01;
const H12 = 0x40;
const PM = 0x20;
const CENTURY = 0x80;
/** SQW frequencies for RS2:RS1 (control bits 4:3, datasheet control register). */
const SQW_HZ = [1, 1024, 4096, 8192];
/** Typical temperature conversion time, tCONV (datasheet electrical characteristics). */
const CONVERSION_MS = 125;
/** The chip converts temperature every 64 seconds on its own. */
const CONVERSION_PERIOD_S = 64;

const bcd = (n: number) => (Math.floor(n / 10) << 4) | (n % 10);
const fromBcd = (b: number) => (b >> 4) * 10 + (b & 0x0f);
const hours = (reg: number) =>
  reg & H12 ? (fromBcd(reg & 0x1f) % 12) + (reg & PM ? 12 : 0) : fromBcd(reg & 0x3f);

/**
 * A Maxim DS3231 temperature-compensated RTC on I2C. Registers follow the datasheet: BCD time
 * (12/24-hour, day 1–7, century bit in the month register), alarm 1 (seconds to day/date) and
 * alarm 2 (minutes to day/date) with the A1M/A2M mask bits, control (EOSC, CONV, RS2:1, INTCN,
 * A2IE, A1IE; 0x1C at power-up), status (OSF, EN32kHz, BSY, A2F, A1F; OSF set at power-up),
 * aging offset and the temperature in 0.25 °C steps. Time advances one second per simulated
 * second; writing the seconds register restarts the countdown. Temperature is converted at
 * power-up, every 64 s and on CONV.
 *
 * The SQW/INT pin is open drain: with INTCN set it is pulled LOW while an enabled alarm flag is
 * set, otherwise it carries the RS square wave.
 * shortcut: the 32kHz output and the aging offset's effect on frequency are not modelled; the
 * chip is always on VCC, so EOSC (which stops the oscillator on battery only) has no effect.
 */
export class Ds3231 implements I2CDevice {
  readonly registers = new Uint8Array(REGISTERS);
  private shadow = new Uint8Array(7);
  /** Wall-clock time, kept as UTC fields so no time zone or DST shifts apply. */
  private wall = 0;
  private ambient = 25;
  private pointer = 0;
  private expectPointer = false;
  private timeWritten = false;
  private secondsWritten = false;
  private tickGeneration = 0;
  private sqwGeneration = 0;
  private sqwLevel = false;
  private ticks = 0;

  constructor(
    private readonly runner: AvrRunner,
    private readonly sqw?: ArduinoPin,
    start: Date = new Date(),
    /** Ambient °C at power-up, converted right away like the real chip does. */
    temperature = 25,
  ) {
    this.temperature = temperature;
    this.registers[CONTROL] = 0x1c;
    this.registers[STATUS] = OSF | EN32KHZ;
    this.registers[3] = 1;
    this.setTime(start);
    this.convert();
    this.updatePin();
  }

  /**
   * Ambient temperature in °C (the chip's range is −40…85 °C). The temperature registers show
   * it after the next conversion: every 64 s, or on CONV.
   */
  get temperature(): number {
    return this.ambient;
  }
  set temperature(v: number) {
    this.ambient = Math.min(85, Math.max(-40, v));
  }

  /** Set the clock to a local date and time; restarts the 1 Hz countdown. */
  setTime(date: Date): void {
    this.wall = Date.UTC(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      date.getHours(),
      date.getMinutes(),
      date.getSeconds(),
    );
    this.render();
    this.restartCountdown();
  }

  /** Current time as a local Date (what the sketch would read). */
  now(): Date {
    const t = new Date(this.wall);
    return new Date(
      t.getUTCFullYear(),
      t.getUTCMonth(),
      t.getUTCDate(),
      t.getUTCHours(),
      t.getUTCMinutes(),
      t.getUTCSeconds(),
    );
  }

  connect(write: boolean): boolean {
    // On START the chip copies its counters to the buffer the bus reads (datasheet I2C section).
    this.shadow = this.registers.slice(0, 7);
    this.expectPointer = write;
    return true;
  }

  write(byte: number): boolean {
    if (this.expectPointer) {
      this.pointer = byte % REGISTERS;
      this.expectPointer = false;
      return true;
    }
    const reg = this.pointer;
    if (reg < 7) {
      this.timeWritten = true;
      if (reg === 0) this.secondsWritten = true;
      this.registers[reg] = byte;
    } else if (reg === STATUS) {
      // OSF, A2F and A1F can only be cleared; EN32kHz is read/write; BSY is read-only.
      const old = this.registers[STATUS]!;
      this.registers[STATUS] = (old & (OSF | A2F | A1F) & byte) | (byte & EN32KHZ) | (old & BSY);
      this.updatePin();
    } else if (reg === CONTROL) {
      const old = this.registers[CONTROL]!;
      this.registers[CONTROL] = byte;
      if (byte & CONV && !(old & CONV) && !(this.registers[STATUS]! & BSY)) this.startConversion();
      this.updatePin();
    } else if (reg < TEMP_MSB) this.registers[reg] = byte; // alarms and aging offset
    this.pointer = (reg + 1) % REGISTERS;
    return true;
  }

  read(): number {
    const reg = this.pointer;
    this.pointer = (reg + 1) % REGISTERS;
    return reg < 7 ? this.shadow[reg]! : this.registers[reg]!;
  }

  stop(): void {
    if (!this.timeWritten) return;
    this.timeWritten = false;
    this.parse();
    if (this.secondsWritten) this.restartCountdown();
    this.secondsWritten = false;
  }

  /** Aging offset register as a signed byte. */
  get aging(): number {
    return (this.registers[AGING]! << 24) >> 24;
  }

  private restartCountdown(): void {
    const generation = ++this.tickGeneration;
    const tick = () => {
      if (generation !== this.tickGeneration) return;
      this.wall += 1000;
      // The day register counts 1–7 and advances at midnight.
      if (this.wall % 86_400_000 === 0) this.registers[3] = (this.registers[3]! % 7) + 1;
      this.render();
      this.checkAlarms();
      if (++this.ticks % CONVERSION_PERIOD_S === 0) this.startConversion();
      this.runner.cpu.addClockEvent(tick, CLOCK_HZ);
    };
    this.runner.cpu.addClockEvent(tick, CLOCK_HZ);
  }

  private startConversion(): void {
    this.registers[STATUS]! |= BSY;
    this.runner.cpu.addClockEvent(() => this.convert(), (CONVERSION_MS / 1000) * CLOCK_HZ);
  }

  private convert(): void {
    const code = Math.round(this.ambient * 4) & 0x3ff;
    this.registers[TEMP_MSB] = code >> 2;
    this.registers[TEMP_MSB + 1] = (code & 3) << 6;
    this.registers[STATUS]! &= ~BSY;
    this.registers[CONTROL]! &= ~CONV;
  }

  private checkAlarms(): void {
    const t = new Date(this.wall);
    const r = this.registers;
    const s = t.getUTCSeconds();
    const m = t.getUTCMinutes();
    const h = t.getUTCHours();
    const day = r[3]! & 0x07;
    const date = t.getUTCDate();
    const dayOrDate = (reg: number) =>
      reg & 0x40 ? (reg & 0x0f) === day : fromBcd(reg & 0x3f) === date;
    // Each field matches when its mask bit (bit 7) is set or its value equals the time.
    const field = (reg: number, value: number) =>
      (reg & 0x80) !== 0 || fromBcd(reg & 0x7f) === value;
    const hour = (reg: number) => (reg & 0x80) !== 0 || hours(reg) === h;
    const dd = (reg: number) => (reg & 0x80) !== 0 || dayOrDate(reg);
    let flags = 0;
    if (field(r[7]!, s) && field(r[8]!, m) && hour(r[9]!) && dd(r[10]!)) flags |= A1F;
    if (s === 0 && field(r[11]!, m) && hour(r[12]!) && dd(r[13]!)) flags |= A2F;
    if (!flags) return;
    r[STATUS]! |= flags;
    this.updatePin();
  }

  /** Time registers → wall clock. */
  private parse(): void {
    const r = this.registers;
    const century = r[5]! & CENTURY ? 100 : 0;
    this.wall = Date.UTC(
      2000 + century + fromBcd(r[6]!),
      fromBcd(r[5]! & 0x1f) - 1,
      fromBcd(r[4]! & 0x3f),
      hours(r[2]!),
      fromBcd(r[1]! & 0x7f),
      fromBcd(r[0]! & 0x7f),
    );
  }

  /** Wall clock → time registers, keeping the 12/24-hour mode the sketch chose. */
  private render(): void {
    const t = new Date(this.wall);
    const r = this.registers;
    const h = t.getUTCHours();
    r[0] = bcd(t.getUTCSeconds());
    r[1] = bcd(t.getUTCMinutes());
    r[2] = r[2]! & H12 ? H12 | (h >= 12 ? PM : 0) | bcd(h % 12 === 0 ? 12 : h % 12) : bcd(h);
    r[4] = bcd(t.getUTCDate());
    const year = t.getUTCFullYear();
    r[5] =
      ((year - 2000) / 100) % 2 >= 1
        ? CENTURY | bcd(t.getUTCMonth() + 1)
        : bcd(t.getUTCMonth() + 1);
    r[6] = bcd(year % 100);
  }

  /** Drive SQW/INT: INT (open drain, LOW when asserted) with INTCN, else the square wave. */
  private updatePin(): void {
    if (!this.sqw) return;
    const pin = this.sqw;
    const control = this.registers[CONTROL]!;
    const status = this.registers[STATUS]!;
    const generation = ++this.sqwGeneration;
    if (control & INTCN) {
      const asserted = (status & A1F && control & A1IE) || (status & A2F && control & A2IE);
      if (asserted) this.runner.setPin(pin, false);
      else this.runner.releasePin(pin);
      return;
    }
    const half = Math.max(1, Math.round(CLOCK_HZ / SQW_HZ[(control >> 3) & 3]! / 2));
    const toggle = () => {
      if (generation !== this.sqwGeneration) return;
      this.sqwLevel = !this.sqwLevel;
      if (this.sqwLevel) this.runner.releasePin(pin);
      else this.runner.setPin(pin, false);
      this.runner.cpu.addClockEvent(toggle, half);
    };
    toggle();
  }
}
