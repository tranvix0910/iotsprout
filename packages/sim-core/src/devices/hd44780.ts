const LINE_LENGTH = 40; // DDRAM bytes per line in 2-line mode
const LINE2 = 0x40;

/**
 * The HD44780 character LCD controller, shared by the I2C backpack and parallel wiring.
 * `bus` feeds it one transfer as the controller sees D7–D0 when EN falls. On a 4-bit interface
 * only D7–D4 carry data, so the low nibble of `bus` is ignored after 4-bit mode is set.
 *
 * Displays with 4 rows use the DDRAM layout of the datasheet: rows 2 and 3 continue lines 0 and
 * 1 after `cols` characters (0x14 and 0x54 on a 20x4).
 */
export class Hd44780 {
  /** Raw DDRAM: two lines of 40 character codes. */
  readonly ddram = new Uint8Array(2 * LINE_LENGTH).fill(0x20);
  /** Custom characters 0–7, 8 rows of 5 bits each. */
  readonly cgram = new Uint8Array(64);
  displayOn = false;
  cursorOn = false;
  blinkOn = false;
  private eightBit = true;
  private pendingHigh: number | undefined;
  private address = 0; // DDRAM address, 0x00–0x27 or 0x40–0x67
  private cgAddress = 0;
  private writingCg = false;
  private increment = true;
  private shiftDisplay = false;
  private shift = 0;

  constructor(
    readonly cols = 16,
    readonly rows = 2,
  ) {}

  /** One EN falling edge with D7–D0 = `bus` and RS = `data`. */
  bus(bus: number, data: boolean): void {
    if (this.eightBit) return this.execute(bus & 0xff, data);
    const nibble = (bus >> 4) & 0x0f;
    if (this.pendingHigh === undefined) {
      this.pendingHigh = nibble;
      return;
    }
    const value = (this.pendingHigh << 4) | nibble;
    this.pendingHigh = undefined;
    this.execute(value, data);
  }

  /** The visible characters of each row. */
  text(): string[] {
    return Array.from({ length: this.rows }, (_, row) => this.line(row));
  }

  /** Cursor position on the visible window, or undefined if it is off-screen. */
  cursor(): { row: number; col: number; visible: boolean; blink: boolean } | undefined {
    const line = this.address >= LINE2 ? 1 : 0;
    const index = mod(this.address - line * LINE2 - this.shift, LINE_LENGTH);
    const state = { visible: this.cursorOn, blink: this.blinkOn };
    if (index < this.cols) return { row: line, col: index, ...state };
    if (this.rows > 2 && index < 2 * this.cols)
      return { row: line + 2, col: index - this.cols, ...state };
    return undefined;
  }

  /** Character code at a visible position (0–7 are custom characters). */
  codeAt(row: number, col: number): number {
    const line = row % 2;
    const index = mod((row >= 2 ? this.cols : 0) + col + this.shift, LINE_LENGTH);
    return this.ddram[line * LINE_LENGTH + index] ?? 0x20;
  }

  private line(row: number): string {
    let out = "";
    for (let col = 0; col < this.cols; col++) out += charOf(this.codeAt(row, col));
    return out;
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
    const line = this.address >= LINE2 ? 1 : 0;
    this.ddram[line * LINE_LENGTH + (this.address - line * LINE2)] = value;
    this.moveAddress(this.increment);
    if (this.shiftDisplay) this.shift += this.increment ? 1 : -1;
  }

  private moveAddress(forward: boolean): void {
    const line = this.address >= LINE2 ? 1 : 0;
    const index = mod(
      line * LINE_LENGTH + (this.address - line * LINE2) + (forward ? 1 : -1),
      2 * LINE_LENGTH,
    );
    this.address = index >= LINE_LENGTH ? LINE2 + index - LINE_LENGTH : index;
  }
}

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** HD44780 A00 character ROM, for the printable range. */
function charOf(code: number): string {
  if (code === 0x5c) return "¥";
  if (code === 0x7e) return "→";
  if (code === 0x7f) return "←";
  if (code >= 0x20 && code < 0x7e) return String.fromCharCode(code);
  return " ";
}
