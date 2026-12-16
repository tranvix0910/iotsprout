import type { SPIDevice } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import { drivenLevel, type PinSource } from "./sevenSegment";

export const ILI9341_WIDTH = 240;
export const ILI9341_HEIGHT = 320;

// Command codes from the ILI9341 datasheet, section 8.
const SWRESET = 0x01;
const SLPIN = 0x10;
const SLPOUT = 0x11;
const INVOFF = 0x20;
const INVON = 0x21;
const DISPOFF = 0x28;
const DISPON = 0x29;
const CASET = 0x2a;
const PASET = 0x2b;
const RAMWR = 0x2c;
const MADCTL = 0x36;
const PIXFMT = 0x3a;

const MY = 0x80;
const MX = 0x40;
const MV = 0x20;
const BGR = 0x08;

export interface Ili9341Pins {
  cs?: PinSource;
  dc?: PinSource;
  rst?: PinSource;
}

/**
 * A 240x320 ILI9341 TFT on the 4-wire SPI interface. D/C LOW marks a command byte, HIGH marks
 * parameters and pixel data. Implements the commands drawing needs: CASET/PASET windows, RAMWR
 * with 16-bit RGB565 pixels, MADCTL rotation (MY, MX, MV, BGR), sleep, display on/off, inversion.
 * Reads return 0 (MISO is not modelled).
 *
 * The framebuffer is what the viewer sees with the module in portrait, header at the bottom.
 * On these modules MADCTL MX=1 is the upright orientation, which Adafruit_ILI9341 uses for
 * setRotation(0).
 */
export class Ili9341 {
  /** Visible pixels in RGB565, row-major, 240 wide. */
  readonly framebuffer = new Uint16Array(ILI9341_WIDTH * ILI9341_HEIGHT);
  displayOn = false;
  sleeping = true;
  inverted = false;
  private madctl = 0;
  private command = -1;
  private params: number[] = [];
  private col = [0, ILI9341_WIDTH - 1];
  private page = [0, ILI9341_HEIGHT - 1];
  private x = 0;
  private y = 0;
  private highByte: number | undefined;

  constructor(
    private readonly runner: ModelRunner,
    private readonly pins: Ili9341Pins = {},
  ) {
    if (pins.rst && pins.rst !== "high" && pins.rst !== "low") {
      const rst = pins.rst;
      runner.onArduinoPin((p, high) => {
        if (p === rst && !high) this.reset();
      });
    }
  }

  /** Whether the chip listens: CS LOW (or not wired, treated as tied to GND). */
  get selected(): boolean {
    return drivenLevel(this.runner, this.pins.cs ?? "low") === false;
  }

  /** One SPI byte from the sketch; returns MISO. */
  readonly transfer: SPIDevice = (byte) => {
    if (!this.selected) return 0xff;
    const dc = drivenLevel(this.runner, this.pins.dc ?? "high");
    if (dc === false) this.startCommand(byte);
    else this.data(byte);
    return 0;
  };

  /** Colour of a visible pixel as RGB565. */
  pixel(x: number, y: number): number {
    return this.framebuffer[y * ILI9341_WIDTH + x] ?? 0;
  }

  /** Colour of a visible pixel as 8-bit channels, as the panel shows it. */
  rgb(x: number, y: number): { r: number; g: number; b: number } {
    let v = this.pixel(x, y);
    if (this.inverted) v = ~v & 0xffff;
    const r = (v >> 11) & 0x1f;
    const g = (v >> 5) & 0x3f;
    const b = v & 0x1f;
    return { r: (r << 3) | (r >> 2), g: (g << 2) | (g >> 4), b: (b << 3) | (b >> 2) };
  }

  // Software reset leaves frame memory unchanged; after a hardware reset it is undefined, so
  // keeping the old contents is a fair stand-in (datasheet reset table).
  private reset(): void {
    this.displayOn = false;
    this.sleeping = true;
    this.inverted = false;
    this.madctl = 0;
    this.command = -1;
    this.col = [0, ILI9341_WIDTH - 1];
    this.page = [0, ILI9341_HEIGHT - 1];
  }

  private startCommand(byte: number): void {
    this.command = byte;
    this.params = [];
    this.highByte = undefined;
    switch (byte) {
      case SWRESET:
        return this.reset();
      case SLPIN:
        this.sleeping = true;
        return;
      case SLPOUT:
        this.sleeping = false;
        return;
      case DISPOFF:
        this.displayOn = false;
        return;
      case DISPON:
        this.displayOn = true;
        return;
      case INVOFF:
        this.inverted = false;
        return;
      case INVON:
        this.inverted = true;
        return;
      case RAMWR:
        this.x = this.col[0]!;
        this.y = this.page[0]!;
        return;
    }
  }

  private data(byte: number): void {
    if (this.command === RAMWR) {
      if (this.highByte === undefined) {
        this.highByte = byte;
        return;
      }
      this.writePixel((this.highByte << 8) | byte);
      this.highByte = undefined;
      return;
    }
    this.params.push(byte);
    const word = (i: number) => ((this.params[i] ?? 0) << 8) | (this.params[i + 1] ?? 0);
    if (this.command === CASET && this.params.length === 4) this.col = [word(0), word(2)];
    else if (this.command === PASET && this.params.length === 4) this.page = [word(0), word(2)];
    else if (this.command === MADCTL && this.params.length === 1) this.madctl = byte;
    // PIXFMT: only 16-bit (0x55) is modelled, which is what the Adafruit library selects.
    else if (this.command === PIXFMT) return;
  }

  private writePixel(color: number): void {
    const mv = (this.madctl & MV) !== 0;
    // (a, b) is the panel memory column/page the address counters point to.
    const a = mv ? this.y : this.x;
    const b = mv ? this.x : this.y;
    const vx = this.madctl & MX ? a : ILI9341_WIDTH - 1 - a;
    const vy = this.madctl & MY ? ILI9341_HEIGHT - 1 - b : b;
    if (vx >= 0 && vx < ILI9341_WIDTH && vy >= 0 && vy < ILI9341_HEIGHT) {
      // With BGR clear the panel's red and blue subpixels take swapped channels.
      const shown = this.madctl & BGR ? color : swapRedBlue(color);
      this.framebuffer[vy * ILI9341_WIDTH + vx] = shown;
    }
    // The column counter runs SC..EC, then wraps and advances the page, per the datasheet.
    if (++this.x > this.col[1]!) {
      this.x = this.col[0]!;
      if (++this.y > this.page[1]!) this.y = this.page[0]!;
    }
  }
}

const swapRedBlue = (c: number) => ((c & 0x1f) << 11) | (c & 0x07e0) | (c >> 11);
