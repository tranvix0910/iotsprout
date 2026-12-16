import type { I2CDevice } from "../avr/i2c";
import { Hd44780 } from "./hd44780";

/** Usual address of a PCF8574 LCD backpack (0x3F on PCF8574A boards). */
export const LCD_I2C_ADDRESS = 0x27;

// PCF8574 port bits on the common backpack, as used by LiquidCrystal_I2C.
const RS = 0x01;
const EN = 0x04;
const BACKLIGHT = 0x08;

/**
 * An HD44780 character LCD behind a PCF8574 I2C backpack (4-bit mode, RW tied low), 16x2 by
 * default or 20x4. Each I2C byte sets the 8 expander outputs; the HD44780 latches a nibble
 * (expander bits 4–7 = D4–D7) when EN falls.
 */
export class Lcd1602 implements I2CDevice {
  readonly controller: Hd44780;
  backlight = false;
  private port = 0;

  constructor(cols = 16, rows = 2) {
    this.controller = new Hd44780(cols, rows);
  }

  get cols() {
    return this.controller.cols;
  }
  get rows() {
    return this.controller.rows;
  }
  get ddram() {
    return this.controller.ddram;
  }
  get cgram() {
    return this.controller.cgram;
  }
  get displayOn() {
    return this.controller.displayOn;
  }
  get cursorOn() {
    return this.controller.cursorOn;
  }
  get blinkOn() {
    return this.controller.blinkOn;
  }

  write(byte: number): boolean {
    const fell = (this.port & EN) !== 0 && (byte & EN) === 0;
    this.port = byte;
    this.backlight = (byte & BACKLIGHT) !== 0;
    if (fell) this.controller.bus(byte & 0xf0, (byte & RS) !== 0);
    return true;
  }

  read(): number {
    return this.port;
  }

  /** The visible characters of each row. */
  text(): string[] {
    return this.controller.text();
  }

  /** Cursor position on the visible window, or undefined if it is off-screen. */
  cursor() {
    return this.controller.cursor();
  }

  /** Character code at a visible position (0–7 are custom characters). */
  codeAt(row: number, col: number): number {
    return this.controller.codeAt(row, col);
  }
}

/** A 20x4 HD44780 LCD on a PCF8574 backpack (LiquidCrystal_I2C lcd(0x27, 20, 4)). */
export class Lcd2004I2c extends Lcd1602 {
  constructor() {
    super(20, 4);
  }
}
