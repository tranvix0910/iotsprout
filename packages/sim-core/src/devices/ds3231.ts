import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { I2CDevice } from "../avr/i2c";
import type { ArduinoPin } from "../avr/pins";

/** Fixed I2C address of the DS3231. */
export const DS3231_I2C_ADDRESS = 0x68;

const REGISTERS = 0x13; // 0x00–0x12; the pointer wraps from 0x12 to 0x00
const ALARM1 = 0x07;
const ALARM2 = 0x0b;
const CONTROL = 0x0e;
const STATUS = 0x0f;
const TEMP_MSB = 0x11;
// Control register bits (datasheet figure 1 and "Control Register (0Eh)").
const CONV = 0x20;
const INTCN = 0x04;
const A2IE = 0x02;
const A1IE = 0x01;
// Status register bits.
const OSF = 0x80;
const EN32KHZ = 0x08;
const BSY = 0x04;
const A2F = 0x02;
const A1F = 0x01;
const H12 = 0x40;
const PM = 0x20;
const CENTURY = 0x80;
/** Square-wave rates selected by RS2:RS1 (control bits 4:3). */
const SQW_HZ = [1, 1024, 4096, 8192];
/** A temperature conversion takes up to 200 ms (datasheet tCONV). */
const CONV_MS = 200;

const bcd = (n: number) => (Math.floor(n / 10) << 4) | (n % 10);
const fromBcd = (b: number) => (b >> 4) * 10 + (b & 0x0f);

/** An hours register (24-hour, or 12-hour with bit 6 and PM in bit 5) as 0–23. */
function hours(reg: number): number {
  if (!(reg & H12)) return fromBcd(reg & 0x3f);
  return (fromBcd(reg & 0x1f) % 12) + (reg & PM ? 12 : 0);
}

/**
 * A DS3231 temperature-compensated real-time clock on I2C (0x68). Registers follow the
 * datasheet: BCD time 0x00–0x06 (century bit in the month register), alarm 1 at 0x07–0x0A
 * (seconds to day/date, mask bits A1M1–A1M4, DY/DT), alarm 2 at 0x0B–0x0D (minutes to day/date),
 * control 0x0E (EOSC, CONV, RS2:1, INTCN, A2IE, A1IE), status 0x0F (OSF, EN32kHz, BSY, A2F, A1F),
 * aging 0x10 and the temperature at 0x11–0x12 in 0.25 °C steps.
 *
 * The clock ticks once per simulated second (a write to the seconds register restarts the
 * countdown, as on the chip). On every tick a matching alarm sets its flag; with INTCN set and
 * the alarm enabled, INT/SQW pulls LOW until the sketch clears the flag. With INTCN clear,
 * INT/SQW outputs the square wave RS2:RS1 select.
 *
 * shortcut: the 32 kHz output is not driven (it would cost 65 536 events per simulated second),
 * and the model always runs on VCC, where EOSC does not stop the oscillator (datasheet: EOSC
 * stops it only on VBAT), so OSF is set only at power-up.
 */
export class Ds3231 implements I2CDevice {
  readonly registers = new Uint8Array(REGISTERS);
  /** Die temperature in °C, as the sensor would measure it. */
  temperature = 25;
  /** Wall-clock time in ms, kept in UTC fields so no time zone or DST shifts apply. */
  private wall = 0;
  private pointer = 0;
  private expectPointer = false;
  private written = new Set<number>();
  private tickGeneration = 0;
  private sqwGeneration = 0;
  private sqwLevel = true;
  private convUntil = -1;

  constructor(
    private readonly runner: ModelRunner,
    private readonly sqw?: ArduinoPin,
    start: Date = new Date(),
    /**
     * Whether the module's coin cell kept the time: the clock starts at `start` with OSF clear.
     * Without it the chip is fresh: OSF is 1 (datasheet: the first time power is applied, so
     * RTClib's lostPower() is true until the sketch clears it) and the time registers hold their
     * reset values, 2000-01-01 00:00:00 with day 1.
     */
    battery = true,
  ) {
    this.registers[CONTROL] = INTCN | 0x18; // power-on: RS2 = RS1 = 1, INTCN = 1
    this.registers[STATUS] = battery ? EN32KHZ : OSF | EN32KHZ;
    this.setTime(battery ? start : new Date(2000, 0, 1, 0, 0, 0));
    if (!battery) this.registers[3] = 0x01;
    this.updateTemperature();
    this.updatePin();
  }

  /** Set the clock to a local date and time; the next tick comes one second later. */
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
    this.restartTicks();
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

  /** Whether INT/SQW is pulled LOW by an alarm (INTCN set). */
  get interrupt(): boolean {
    const c = this.registers[CONTROL]!;
    const s = this.registers[STATUS]!;
    return (c & INTCN) !== 0 && ((c & A1IE && s & A1F) || (c & A2IE && s & A2F)) !== 0;
  }

  connect(write: boolean): boolean {
    this.expectPointer = write;
    this.updateTemperature();
    return true;
  }

  write(byte: number): boolean {
    if (this.expectPointer) {
      this.pointer = byte % REGISTERS;
      this.expectPointer = false;
      return true;
    }
    const reg = this.pointer;
    if (reg === STATUS) {
      // OSF, A2F and A1F can only be cleared (written 0); BSY is read-only.
      const old = this.registers[STATUS]!;
      const cleared = old & (OSF | A2F | A1F) & byte;
      this.registers[STATUS] = cleared | (byte & EN32KHZ) | (old & BSY);
    } else if (reg === TEMP_MSB || reg === TEMP_MSB + 1) {
      // read-only
    } else {
      this.registers[reg] = byte;
      if (reg === CONTROL) {
        if (byte & CONV) this.convUntil = this.runner.millis + CONV_MS;
      }
    }
    if (reg <= 0x06) this.written.add(reg);
    this.pointer = (reg + 1) % REGISTERS;
    if (reg === CONTROL) this.updatePin();
    else if (reg === STATUS) this.updateInterrupt();
    return true;
  }

  read(): number {
    const value = this.registers[this.pointer] ?? 0;
    this.pointer = (this.pointer + 1) % REGISTERS;
    return value;
  }

  stop(): void {
    if (!this.written.size) return;
    const seconds = this.written.has(0);
    this.written.clear();
    this.parse();
    if (seconds) this.restartTicks();
  }

  private restartTicks(): void {
    const generation = ++this.tickGeneration;
    const tick = () => {
      if (generation !== this.tickGeneration) return;
      this.tick();
      this.runner.cpu.addClockEvent(tick, CLOCK_HZ);
    };
    this.runner.cpu.addClockEvent(tick, CLOCK_HZ);
  }

  private tick(): void {
    // EOSC set: the oscillator runs on VCC anyway, so the clock keeps going (datasheet: EOSC
    // only stops it on battery power).
    this.wall += 1000;
    this.render();
    const r = this.registers;
    const t = new Date(this.wall);
    const now = {
      s: t.getUTCSeconds(),
      m: t.getUTCMinutes(),
      h: t.getUTCHours(),
      date: t.getUTCDate(),
      day: r[0x03]! & 0x07,
    };
    if (alarmMatches(r, ALARM1, now, true)) r[STATUS]! |= A1F;
    if (now.s === 0 && alarmMatches(r, ALARM2, now, false)) r[STATUS]! |= A2F;
    this.updateInterrupt();
  }

  /** Time registers → wall clock (after the sketch writes them). */
  private parse(): void {
    const r = this.registers;
    const month = r[5]!;
    const year = 2000 + (month & CENTURY ? 100 : 0) + fromBcd(r[6]!);
    this.wall = Date.UTC(
      year,
      fromBcd(month & 0x1f) - 1,
      fromBcd(r[4]! & 0x3f),
      hours(r[2]!),
      fromBcd(r[1]! & 0x7f),
      fromBcd(r[0]! & 0x7f),
    );
  }

  /** Wall clock → time registers, keeping the 12/24-hour mode and day of week the sketch set. */
  private render(): void {
    const prev = new Date(this.wall - 1000);
    const t = new Date(this.wall);
    const r = this.registers;
    r[0] = bcd(t.getUTCSeconds());
    r[1] = bcd(t.getUTCMinutes());
    const h = t.getUTCHours();
    r[2] = r[2]! & H12 ? H12 | (h >= 12 ? PM : 0) | bcd(h % 12 === 0 ? 12 : h % 12) : bcd(h);
    // The day of week (1–7) is a free-running counter that steps at midnight.
    if (t.getUTCDate() !== prev.getUTCDate() && r[3]) r[3] = (r[3] % 7) + 1;
    else if (!r[3]) r[3] = t.getUTCDay() || 7;
    r[4] = bcd(t.getUTCDate());
    r[5] = bcd(t.getUTCMonth() + 1) | (t.getUTCFullYear() >= 2100 ? CENTURY : 0);
    r[6] = bcd(t.getUTCFullYear() % 100);
  }

  /** Temperature registers: a signed integer and quarter degrees in bits 7:6 of 0x12. */
  private updateTemperature(): void {
    const r = this.registers;
    const busy = this.runner.millis < this.convUntil;
    if (!busy && r[CONTROL]! & CONV) r[CONTROL]! &= ~CONV; // conversion finished
    r[STATUS] = (r[STATUS]! & ~BSY) | (busy ? BSY : 0);
    const quarters = Math.round(Math.min(127.75, Math.max(-128, this.temperature)) * 4);
    r[TEMP_MSB] = (quarters >> 2) & 0xff;
    r[TEMP_MSB + 1] = (quarters & 3) << 6;
  }

  /** With INTCN set, INT/SQW follows the alarm flags; the square wave keeps its own timing. */
  private updateInterrupt(): void {
    if (this.sqw && this.registers[CONTROL]! & INTCN) this.runner.setPin(this.sqw, !this.interrupt);
  }

  /** Drive INT/SQW: alarm interrupt (active LOW, open drain) or the square wave. */
  private updatePin(): void {
    if (!this.sqw) return;
    const control = this.registers[CONTROL]!;
    if (control & INTCN) {
      this.sqwGeneration++;
      this.runner.setPin(this.sqw, !this.interrupt);
      return;
    }
    const generation = ++this.sqwGeneration;
    const half = Math.max(1, Math.round(CLOCK_HZ / SQW_HZ[(control >> 3) & 3]! / 2));
    const pin = this.sqw;
    const toggle = () => {
      if (generation !== this.sqwGeneration) return;
      this.sqwLevel = !this.sqwLevel;
      this.runner.setPin(pin, this.sqwLevel);
      this.runner.cpu.addClockEvent(toggle, half);
    };
    toggle();
  }
}

/**
 * Whether an alarm's registers match the time (datasheet table 2). Bit 7 of each alarm byte is
 * its mask bit (1 = ignore that field); bit 6 of the day/date byte selects day of week (DY).
 */
function alarmMatches(
  r: Uint8Array,
  base: number,
  now: { s: number; m: number; h: number; date: number; day: number },
  withSeconds: boolean,
): boolean {
  const bytes = Array.from(r.subarray(base, base + (withSeconds ? 4 : 3)));
  if (!withSeconds) bytes.unshift(0x80); // alarm 2 has no seconds: it fires at :00
  const [sec, min, hr, dd] = bytes as [number, number, number, number];
  const masked = (b: number) => (b & 0x80) !== 0;
  if (!masked(sec) && fromBcd(sec & 0x7f) !== now.s) return false;
  if (!masked(min) && fromBcd(min & 0x7f) !== now.m) return false;
  if (!masked(hr) && hours(hr & 0x7f) !== now.h) return false;
  if (masked(dd)) return true;
  return dd & 0x40 ? (dd & 0x0f) === now.day : fromBcd(dd & 0x3f) === now.date;
}
