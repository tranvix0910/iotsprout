import type { I2CDevice } from "../avr/i2c";

/** Usual address of a PCF8574 LCD backpack (0x3F on PCF8574A boards). */
export const LCD_I2C_ADDRESS = 0x27;

// PCF8574 port bits on the common backpack, as used by LiquidCrystal_I2C.
const RS = 0x01;
const EN = 0x04;
const BACKLIGHT = 0x08;

const COLS = 16;
const LINE_LENGTH = 40; // DDRAM bytes per line in 2-line mode
const LINE2 = 0x40;

/**
 * A 16x2 HD44780 character LCD behind a PCF8574 I2C backpack (4-bit mode, RW tied low).
 * Each I2C byte sets the 8 expander outputs; the HD44780 latches a nibble when EN falls.
 */
export class Lcd1602 implements I2CDevice {
  /** Raw DDRAM: two lines of 40 character codes. */
  readonly ddram = new Uint8Array(2 * LINE_LENGTH).fill(0x20);
  /** Custom characters 0–7, 8 rows of 5 bits each. */
  readonly cgram = new Uint8Array(64);
  backlight = false;
  displayOn = false;
  cursorOn = false;
  blinkOn = false;
  private port = 0;
  private eightBit = true;
  private pendingHigh: number | undefined;
  private address = 0; // DDRAM address, 0x00–0x27 or 0x40–0x67
  private cgAddress = 0;
  private writingCg = false;
  private increment = true;
  private shiftDisplay = false;
  private shift = 0;

  write(byte: number): boolean {
    const fell = (this.port & EN) !== 0 && (byte & EN) === 0;
    this.port = byte;
    this.backlight = (byte & BACKLIGHT) !== 0;
    if (fell) this.latch(byte >> 4, (byte & RS) !== 0);
    return true;
  }

  read(): number {
    return this.port;
  }

  /** The 16 visible characters of each line. */
  text(): [string, string] {
    return [this.line(0), this.line(1)];
  }

  /** Cursor position on the visible window, or undefined if it is off-screen. */
  cursor(): { row: number; col: number; visible: boolean; blink: boolean } | undefined {
    const row = this.address >= LINE2 ? 1 : 0;
    const col =
      (((this.address - row * LINE2 - this.shift) % LINE_LENGTH) + LINE_LENGTH) % LINE_LENGTH;
    if (col >= COLS) return undefined;
    return { row, col, visible: this.cursorOn, blink: this.blinkOn };
  }

  /** Character code at a visible position (0–7 are custom characters). */
  codeAt(row: number, col: number): number {
    const index = (((col + this.shift) % LINE_LENGTH) + LINE_LENGTH) % LINE_LENGTH;
    return this.ddram[row * LINE_LENGTH + index] ?? 0x20;
  }

  private line(row: number): string {
    let out = "";
    for (let col = 0; col < COLS; col++) out += charOf(this.codeAt(row, col));
    return out;
  }

  private latch(nibble: number, data: boolean): void {
    if (this.eightBit) {
      // Before 4-bit mode is set only D7–D4 are wired, so each nibble is a whole 8-bit write.
      this.execute(nibble << 4, data);
      return;
    }
    if (this.pendingHigh === undefined) {
      this.pendingHigh = nibble;
      return;
    }
    const value = (this.pendingHigh << 4) | nibble;
    this.pendingHigh = undefined;
    this.execute(value, data);
  }

  private execute(value: number, data: boolean): void {
    if (data) return this.writeData(value);
    if (value & 0x80) {
      // Out-of-range addresses wrap within the line, like setCursor past column 39.
      this.address = (value & LINE2) + ((value & 0x3f) % LINE_LENGTH);
      this.writingCg = false;
    } else if (value & 0x40) {
      this.cgAddress = value & 0x3f;
      this.writingCg = true;
    } else if (value & 0x20) {
      this.eightBit = (value & 0x10) !== 0;
      this.pendingHigh = undefined;
    } else if (value & 0x10) {
      const right = (value & 0x04) !== 0;
      if (value & 0x08) this.shift += right ? -1 : 1;
      else this.moveAddress(right);
    } else if (value & 0x08) {
      this.displayOn = (value & 0x04) !== 0;
      this.cursorOn = (value & 0x02) !== 0;
      this.blinkOn = (value & 0x01) !== 0;
    } else if (value & 0x04) {
      this.increment = (value & 0x02) !== 0;
      this.shiftDisplay = (value & 0x01) !== 0;
    } else if (value & 0x02) {
      this.address = 0;
      this.shift = 0;
    } else if (value & 0x01) {
      this.ddram.fill(0x20);
      this.address = 0;
      this.shift = 0;
      this.increment = true;
    }
  }

  private writeData(value: number): void {
    if (this.writingCg) {
      this.cgram[this.cgAddress] = value & 0x1f;
      this.cgAddress = (this.cgAddress + (this.increment ? 1 : -1)) & 0x3f;
      return;
    }
    const row = this.address >= LINE2 ? 1 : 0;
    this.ddram[row * LINE_LENGTH + (this.address - row * LINE2)] = value;
    this.moveAddress(this.increment);
    if (this.shiftDisplay) this.shift += this.increment ? 1 : -1;
  }

  private moveAddress(forward: boolean): void {
    const row = this.address >= LINE2 ? 1 : 0;
    let index = row * LINE_LENGTH + (this.address - row * LINE2) + (forward ? 1 : -1);
    index = (index + 2 * LINE_LENGTH) % (2 * LINE_LENGTH);
    this.address = index >= LINE_LENGTH ? LINE2 + index - LINE_LENGTH : index;
  }
}

/** HD44780 A00 character ROM, for the printable range. */
function charOf(code: number): string {
  if (code === 0x5c) return "¥";
  if (code === 0x7e) return "→";
  if (code === 0x7f) return "←";
  if (code >= 0x20 && code < 0x7e) return String.fromCharCode(code);
  return " ";
}
