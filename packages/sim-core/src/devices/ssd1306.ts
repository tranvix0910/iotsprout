import type { I2CDevice } from "../avr/i2c";

export const SSD1306_I2C_ADDRESS = 0x3c;

const WIDTH = 128;
const HEIGHT = 64;
const PAGES = HEIGHT / 8;

/** Number of argument bytes that follow each multi-byte command (datasheet section 9). */
const ARGS: Record<number, number> = {
  0x20: 1, // memory addressing mode
  0x21: 2, // column address
  0x22: 2, // page address
  0x26: 6, // horizontal scroll setup
  0x27: 6,
  0x29: 5, // vertical and horizontal scroll setup
  0x2a: 5,
  0x81: 1, // contrast
  0x8d: 1, // charge pump
  0xa3: 2, // vertical scroll area
  0xa8: 1, // multiplex ratio
  0xd3: 1, // display offset
  0xd5: 1, // clock divide
  0xd9: 1, // pre-charge period
  0xda: 1, // COM pins configuration
  0xdb: 1, // VCOMH deselect level
};

/**
 * A 128x64 SSD1306 OLED on I2C. After the address, each transfer starts with a control byte:
 * 0x00 = commands follow, 0x40 = display data follows. Bit 7 (Co) set means only one byte
 * follows before the next control byte.
 * shortcut: scrolling, display offset and start line are accepted but not rendered; add them
 * if a lesson uses startscrollright() or similar.
 */
export class Ssd1306 implements I2CDevice {
  /** Display RAM as the chip stores it: 8 pages of 128 column bytes, bit 0 = top row. */
  readonly ram = new Uint8Array(WIDTH * PAGES);
  displayOn = false;
  inverted = false;
  contrast = 0x7f;
  /** True when every pixel is forced on (command 0xA5). */
  allOn = false;
  private segRemap = false;
  private comReverse = false;
  private mode = 2; // 0 horizontal, 1 vertical, 2 page (reset default)
  private col = 0;
  private page = 0;
  private colStart = 0;
  private colEnd = WIDTH - 1;
  private pageStart = 0;
  private pageEnd = PAGES - 1;
  private control: number | undefined;
  private command: number[] = [];

  connect(): boolean {
    this.control = undefined;
    return true;
  }

  write(byte: number): boolean {
    if (this.control === undefined) {
      this.control = byte;
      return true;
    }
    if (this.control & 0x40) this.writeData(byte);
    else this.writeCommand(byte);
    if (this.control & 0x80) this.control = undefined;
    return true;
  }

  stop(): void {
    this.control = undefined;
  }

  /**
   * Whether the pixel at (x, y) is lit, with (0, 0) at the top-left of the glass. Assumes the
   * panel is mounted the way Adafruit_SSD1306 expects (it sends 0xA1 and 0xC8).
   */
  pixel(x: number, y: number): boolean {
    if (!this.displayOn) return false;
    if (this.allOn) return true;
    const col = this.segRemap ? x : WIDTH - 1 - x;
    const row = this.comReverse ? y : HEIGHT - 1 - y;
    const on = (((this.ram[(row >> 3) * WIDTH + col] ?? 0) >> (row & 7)) & 1) === 1;
    return on !== this.inverted;
  }

  /** Lit pixels as rows of booleans, top to bottom. */
  pixels(): boolean[][] {
    return Array.from({ length: HEIGHT }, (_, y) =>
      Array.from({ length: WIDTH }, (_, x) => this.pixel(x, y)),
    );
  }

  private writeCommand(byte: number): void {
    const cmd = this.command;
    cmd.push(byte);
    const need = ARGS[cmd[0] ?? 0] ?? 0;
    if (cmd.length <= need) return;
    this.command = [];
    const [op = 0, a = 0, b = 0] = cmd;
    if (op === 0x20) this.mode = a & 3;
    else if (op === 0x21) {
      this.colStart = a & 0x7f;
      this.colEnd = b & 0x7f;
      this.col = this.colStart;
    } else if (op === 0x22) {
      this.pageStart = a & 7;
      this.pageEnd = b & 7;
      this.page = this.pageStart;
    } else if (op === 0x81) this.contrast = a;
    else if (op <= 0x0f) this.col = (this.col & 0xf0) | op;
    else if (op <= 0x1f) this.col = ((op & 0x07) << 4) | (this.col & 0x0f);
    else if (op >= 0xb0 && op <= 0xb7) this.page = op & 7;
    else if (op === 0xa0 || op === 0xa1) this.segRemap = op === 0xa1;
    else if (op === 0xc0 || op === 0xc8) this.comReverse = op === 0xc8;
    else if (op === 0xa4 || op === 0xa5) this.allOn = op === 0xa5;
    else if (op === 0xa6 || op === 0xa7) this.inverted = op === 0xa7;
    else if (op === 0xae || op === 0xaf) this.displayOn = op === 0xaf;
  }

  private writeData(byte: number): void {
    this.ram[this.page * WIDTH + this.col] = byte;
    if (this.mode === 2) {
      this.col = (this.col + 1) % WIDTH;
    } else if (this.mode === 0) {
      if (this.col < this.colEnd) this.col++;
      else {
        this.col = this.colStart;
        this.page = this.page < this.pageEnd ? this.page + 1 : this.pageStart;
      }
    } else if (this.page < this.pageEnd) this.page++;
    else {
      this.page = this.pageStart;
      this.col = this.col < this.colEnd ? this.col + 1 : this.colStart;
    }
  }
}
