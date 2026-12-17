import type { SPIDevice } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import { drivenLevel, type PinSource } from "./sevenSegment";

// Register addresses (Maxim MAX7219 datasheet, table 2); 0x0 is No-Op.
const DECODE_MODE = 0x9;
const INTENSITY = 0xa;
const SCAN_LIMIT = 0xb;
const SHUTDOWN = 0xc;
const DISPLAY_TEST = 0xf;

/** Code B font (table 5): segments as the no-decode register bits, D6 = A … D0 = G. */
const CODE_B = [
  0x7e, 0x30, 0x6d, 0x79, 0x33, 0x5b, 0x5f, 0x70, 0x7f, 0x7b, 0x01, 0x4f, 0x37, 0x0e, 0x67, 0x00,
];

/** One MAX7219: its digit and control registers, as the datasheet's power-up state. */
export class Max7219Chip {
  readonly digits = new Uint8Array(8);
  decodeMode = 0;
  /** 0–15: LED current duty (2·n + 1)/32. */
  intensity = 0;
  /** Digits 0..scanLimit are scanned; the rest stay dark. */
  scanLimit = 0;
  /** Power-up is shutdown mode (datasheet: "display blanked, shutdown mode"). */
  shutdown = true;
  displayTest = false;

  write(address: number, data: number): void {
    if (address >= 1 && address <= 8) this.digits[address - 1] = data;
    else if (address === DECODE_MODE) this.decodeMode = data;
    else if (address === INTENSITY) this.intensity = data & 0x0f;
    else if (address === SCAN_LIMIT) this.scanLimit = data & 0x07;
    else if (address === SHUTDOWN) this.shutdown = (data & 1) === 0;
    else if (address === DISPLAY_TEST) this.displayTest = (data & 1) === 1;
    // No-Op (0x0) and the unused 0xD/0xE do nothing.
  }

  /**
   * Segment byte driven on digit `d` (bit 7 = DP/SEG DP, bit 6 = A … bit 0 = G), after Code B
   * decoding, scan limit, shutdown and display test.
   */
  segments(d: number): number {
    if (this.displayTest) return 0xff;
    if (this.shutdown || d > this.scanLimit) return 0;
    const raw = this.digits[d]!;
    return (this.decodeMode >> d) & 1 ? (raw & 0x80) | CODE_B[raw & 0x0f]! : raw;
  }

  /** Brightness 1–16 of lit LEDs (intensity + 1; display test runs at full current). */
  get level(): number {
    return this.displayTest ? 16 : this.intensity + 1;
  }
}

export interface Max7219Pins {
  din?: PinSource;
  clk?: PinSource;
  cs?: PinSource;
}

/**
 * MAX7219 LED drivers chained DOUT → DIN. DIN is shifted in on each rising CLK edge, MSB
 * first; the rising edge of LOAD (CS) latches the last 16 bits each chip holds (D11–D8
 * address, D7–D0 data). Chip 0 is the one wired to the board's DIN, so in a chain of n the
 * first 16-bit word clocked out lands in chip n-1. Bit-banged pins (LedControl's shiftOut) and
 * the hardware SPI bus both work; DOUT of the last chip is not modelled.
 */
export class Max7219 {
  readonly chips: Max7219Chip[];
  /** Bits shifted in since the last latch, oldest first; only the last 16·n matter. */
  private bits: number[] = [];
  private clk: boolean;
  private cs: boolean;

  constructor(
    private readonly runner: ModelRunner,
    private readonly pins: Max7219Pins,
    count = 1,
  ) {
    this.chips = Array.from({ length: count }, () => new Max7219Chip());
    this.clk = this.level(pins.clk);
    this.cs = this.level(pins.cs);
    runner.onArduinoPin((p) => {
      if (p === pins.clk) {
        const high = this.level(pins.clk);
        if (high && !this.clk) this.shift(this.level(pins.din) ? 1 : 0);
        this.clk = high;
      } else if (p === pins.cs) {
        const high = this.level(pins.cs);
        if (high && !this.cs) this.latch();
        this.cs = high;
      }
    });
  }

  private level(pin: PinSource | undefined): boolean {
    return drivenLevel(this.runner, pin) ?? false;
  }

  private shift(bit: number): void {
    this.bits.push(bit);
    const keep = 16 * this.chips.length;
    if (this.bits.length > keep) this.bits.splice(0, this.bits.length - keep);
  }

  /** One byte from the hardware SPI bus (MSB first, as SPI_MODE0 sends it). */
  readonly transfer: SPIDevice = (byte) => {
    for (let i = 7; i >= 0; i--) this.shift((byte >> i) & 1);
    return 0xff;
  };

  private latch(): void {
    // The newest 16 bits sit in chip 0, the 16 before them in chip 1, and so on.
    const n = this.chips.length;
    const bits = [...Array<number>(16 * n - this.bits.length).fill(0), ...this.bits];
    for (let c = 0; c < n; c++) {
      const word = bits.slice((n - 1 - c) * 16, (n - c) * 16).reduce((w, b) => (w << 1) | b, 0);
      this.chips[c]!.write((word >> 8) & 0x0f, word & 0xff);
    }
    this.bits = [];
  }

  /**
   * LED levels of an 8x8 matrix per chip, row-major, `8·n` wide: 0 = dark, 1–16 = brightness.
   * Digit d drives row d (top first); segment bit 7 is the leftmost column. Chip 0 is the
   * rightmost module, as on the FC-16 4-in-1 boards, whose input header is on the right.
   */
  matrix(): Uint8Array {
    const n = this.chips.length;
    const width = 8 * n;
    const out = new Uint8Array(width * 8);
    this.chips.forEach((chip, c) => {
      const x0 = (n - 1 - c) * 8;
      for (let row = 0; row < 8; row++) {
        const seg = chip.segments(row);
        for (let col = 0; col < 8; col++)
          if ((seg >> (7 - col)) & 1) out[row * width + x0 + col] = chip.level;
      }
    });
    return out;
  }
}
