import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { I2CDevice } from "../avr/i2c";
import type { ArduinoPin } from "../avr/pins";

/** Fixed I2C address of the DS1307. */
export const DS1307_I2C_ADDRESS = 0x68;

const REGISTERS = 64; // 0x00–0x07 clock and control, 0x08–0x3F battery-backed RAM
const CONTROL = 0x07;
const CH = 0x80; // clock halt, bit 7 of the seconds register
const H12 = 0x40; // 12-hour mode, bit 6 of the hours register
const PM = 0x20;
const SQWE = 0x10;
const OUT = 0x80;
/** Square-wave frequencies selected by RS1:RS0 in the control register (datasheet table 2). */
const SQW_HZ = [1, 4096, 8192, 32768];

const bcd = (n: number) => (Math.floor(n / 10) << 4) | (n % 10);
const fromBcd = (b: number) => (b >> 4) * 10 + (b & 0x0f);

/**
 * A DS1307 real-time clock on I2C. Registers follow the datasheet: BCD seconds (bit 7 = CH),
 * minutes, hours (12/24-hour), day of week (1–7), date, month, year (00–99 = 2000–2099),
 * control (OUT, SQWE, RS1:0) and 56 bytes of RAM. The register pointer wraps from 0x3F to 0x00.
 * Time advances with simulated time while CH is clear, and a START latches the current time,
 * as the chip copies its counters to the user buffer on every START.
 */
export class Ds1307 implements I2CDevice {
  readonly registers = new Uint8Array(REGISTERS);
  /** Wall-clock time in ms, kept as UTC fields so no time zone or DST shifts apply. */
  private wall = 0;
  /** Simulated ms at which `wall` was last brought up to date. */
  private anchor = 0;
  private dowOffset = 6; // makes Monday 1 … Sunday 7, the convention RTClib writes
  private pointer = 0;
  private expectPointer = false;
  private timeWritten = false;
  private sqwGeneration = 0;
  private sqwLevel = false;

  constructor(
    private readonly runner: ModelRunner,
    private readonly sqw?: ArduinoPin,
    start: Date = new Date(),
  ) {
    this.setTime(start);
    this.updateSqw();
  }

  /** Set the clock to a local date and time, and start it (clears CH). */
  setTime(date: Date): void {
    this.wall = Date.UTC(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      date.getHours(),
      date.getMinutes(),
      date.getSeconds(),
    );
    this.anchor = this.runner.millis;
    this.registers[0] = 0;
    this.render();
  }

  /** Current time as a local Date (what the sketch would read). */
  now(): Date {
    this.sync();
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

  /** True while the oscillator runs (CH clear). */
  get running(): boolean {
    return ((this.registers[0] ?? 0) & CH) === 0;
  }

  connect(write: boolean): boolean {
    this.sync();
    this.expectPointer = write;
    return true;
  }

  write(byte: number): boolean {
    if (this.expectPointer) {
      this.pointer = byte % REGISTERS;
      this.expectPointer = false;
      return true;
    }
    if (this.pointer < CONTROL) this.timeWritten = true;
    this.registers[this.pointer] = byte;
    if (this.pointer === CONTROL) this.updateSqw();
    this.pointer = (this.pointer + 1) % REGISTERS;
    return true;
  }

  read(): number {
    const value = this.registers[this.pointer] ?? 0;
    this.pointer = (this.pointer + 1) % REGISTERS;
    return value;
  }

  stop(): void {
    if (!this.timeWritten) return;
    this.timeWritten = false;
    this.parse();
  }

  /** Bring the time registers up to date with simulated time. */
  private sync(): void {
    const now = this.runner.millis;
    if (!this.running) {
      this.anchor = now;
      return;
    }
    const seconds = Math.floor((now - this.anchor) / 1000);
    if (seconds <= 0) return;
    this.wall += seconds * 1000;
    this.anchor += seconds * 1000;
    this.render();
  }

  /** Time registers → wall clock. Writing the seconds register restarts the 1 Hz countdown. */
  private parse(): void {
    const r = this.registers;
    const hourReg = r[2] ?? 0;
    let hour: number;
    if (hourReg & H12) {
      hour = fromBcd(hourReg & 0x1f) % 12;
      if (hourReg & PM) hour += 12;
    } else hour = fromBcd(hourReg & 0x3f);
    this.wall = Date.UTC(
      2000 + fromBcd(r[6] ?? 0),
      fromBcd((r[5] ?? 1) & 0x1f) - 1,
      fromBcd((r[4] ?? 1) & 0x3f),
      hour,
      fromBcd((r[1] ?? 0) & 0x7f),
      fromBcd((r[0] ?? 0) & 0x7f),
    );
    const day = new Date(this.wall).getUTCDay();
    this.dowOffset = (((((r[3] ?? 1) & 0x07) - 1 - day) % 7) + 7) % 7;
    this.anchor = this.runner.millis;
  }

  /** Wall clock → time registers, keeping CH and the 12/24-hour mode the sketch chose. */
  private render(): void {
    const t = new Date(this.wall);
    const r = this.registers;
    r[0] = ((r[0] ?? 0) & CH) | bcd(t.getUTCSeconds());
    r[1] = bcd(t.getUTCMinutes());
    const h = t.getUTCHours();
    r[2] = (r[2] ?? 0) & H12 ? H12 | (h >= 12 ? PM : 0) | bcd(h % 12 === 0 ? 12 : h % 12) : bcd(h);
    r[3] = ((t.getUTCDay() + this.dowOffset) % 7) + 1;
    r[4] = bcd(t.getUTCDate());
    r[5] = bcd(t.getUTCMonth() + 1);
    r[6] = bcd(t.getUTCFullYear() % 100);
  }

  /** Drive SQW: a square wave when SQWE is set, else the OUT bit level. */
  private updateSqw(): void {
    if (!this.sqw) return;
    const generation = ++this.sqwGeneration;
    const control = this.registers[CONTROL] ?? 0;
    if (!(control & SQWE)) {
      this.runner.setPin(this.sqw, (control & OUT) !== 0);
      return;
    }
    const half = Math.max(1, Math.round(CLOCK_HZ / (SQW_HZ[control & 0x03] ?? 1) / 2));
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
