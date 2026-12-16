import { CLOCK_HZ, type SPIDevice } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";
import { drivenLevel, type PinSource } from "./sevenSegment";

/**
 * SSD16xx panels in pixels: sources (width, RAM bits per row) by gate lines (height). `red`
 * panels show the RED RAM. `fullMs` and `partialMs` are the module's published refresh times
 * (Waveshare: 1.54" and 2.13" V2 full 2 s, partial 0.3 s; 2.9" V2 3 s and 0.6 s; 2.13" B/W/R
 * 15 s, 2.9" B/W/R 14 s, 4.2" B/W 5 s); a panel without them uses EPAPER_BUSY_MS.
 */
export const EPAPER_PANELS: Record<
  "1.54" | "2.13" | "2.9" | "2.13-bwr" | "2.9-bwr" | "4.2",
  { width: number; height: number; red?: boolean; fullMs?: number; partialMs?: number }
> = {
  "1.54": { width: 200, height: 200, fullMs: 2000, partialMs: 300 },
  "2.13": { width: 122, height: 250, fullMs: 2000, partialMs: 300 },
  "2.9": { width: 128, height: 296, fullMs: 3000, partialMs: 600 },
  "2.13-bwr": { width: 122, height: 250, red: true, fullMs: 15_000 },
  "2.9-bwr": { width: 128, height: 296, red: true, fullMs: 14_000 },
  "4.2": { width: 400, height: 300, fullMs: 5000 },
};
export type EpaperSize = keyof typeof EPAPER_PANELS;

/**
 * Pixel codes in `panel` for every e-paper model: 1 is white paper, 0 black ink, then the inks
 * of the colour panels. The canvas maps them to colours with EPAPER_INK.
 */
export const EPAPER_CODE = {
  black: 0,
  white: 1,
  red: 2,
  green: 3,
  blue: 4,
  yellow: 5,
  orange: 6,
} as const;

// Command codes of the SSD1680/SSD1681 controllers on Waveshare's B/W modules (datasheet
// section 6, "Command Table").
const SW_RESET = 0x12;
const DEEP_SLEEP = 0x10;
const DATA_ENTRY = 0x11;
const MASTER_ACTIVATION = 0x20;
const UPDATE_CONTROL_1 = 0x21;
const UPDATE_CONTROL_2 = 0x22;
const WRITE_BW = 0x24;
const WRITE_RED = 0x26;
const RAM_X_RANGE = 0x44;
const RAM_Y_RANGE = 0x45;
const RAM_X_COUNTER = 0x4e;
const RAM_Y_COUNTER = 0x4f;

/** Display Update Control 2 bit that runs the display waveform (0xF7, 0xC7, 0xFF all set it). */
const UPDATE_DISPLAY = 0x04;
/** Display Mode 2 (partial update waveform). */
const UPDATE_MODE_2 = 0x08;
const ms = (n: number) => Math.round((n / 1000) * CLOCK_HZ);
/** BUSY time of each operation. A full refresh flashes the panel for about 2 s. */
export const EPAPER_BUSY_MS = { reset: 2, full: 2000, partial: 300 } as const;

export interface EpaperPins {
  cs?: PinSource;
  dc?: PinSource;
  rst?: ArduinoPin;
  busy?: ArduinoPin;
}

/**
 * A black-and-white e-paper module with an SSD1680-family controller on 4-wire SPI, the command
 * set of Waveshare's 1.54", 2.13" and 2.9" (V2) modules. D/C LOW marks a command, HIGH its
 * parameters or RAM data. The sketch fills the B/W RAM (bit 1 = white, MSB = leftmost pixel)
 * through the RAM window (0x44/0x45), address counters (0x4E/0x4F) and data entry mode (0x11);
 * Master Activation (0x20) then shows the RAM on the panel while BUSY is HIGH. The image stays
 * when power and SPI go away, as on real e-paper.
 *
 * On the B/W/R panels (SSD1680 with red ink) a 1 bit in the RED RAM shows red over the B/W RAM,
 * after Display Update Control 1's red option (A[7:4]); those panels have no partial waveform,
 * so every refresh takes the full time.
 *
 * On B/W panels the red RAM (0x26) is not shown: it holds the previous image, and a partial
 * refresh (Display Mode 2) drives only the pixels where it differs from the B/W RAM.
 *
 * shortcut: waveform, voltage and LUT commands are
 * accepted and ignored; the 3-wire (9-bit) SPI mode is not modelled.
 */
export class Epaper {
  readonly width: number;
  readonly height: number;
  /** Whether the panel has red ink (RED RAM shown). */
  readonly hasRed: boolean;
  private readonly fullMs: number;
  private readonly partialMs: number;
  /** Bytes per RAM row (each holds 8 pixels). */
  readonly rowBytes: number;
  readonly bw: Uint8Array;
  readonly red: Uint8Array;
  /** What the panel shows: one byte per pixel, 1 = white, row by row. */
  readonly panel: Uint8Array;
  /** Number of completed display refreshes. */
  refreshes = 0;
  sleeping = false;
  private busyUntil = 0;
  private command = -1;
  private params: number[] = [];
  private entry = 0x03;
  private xRange: [number, number];
  private yRange: [number, number];
  private x = 0;
  private y = 0;
  private update1 = 0x00;
  private update2 = 0xff;
  private generation = 0;

  constructor(
    private readonly runner: ModelRunner,
    private readonly pins: EpaperPins = {},
    size: EpaperSize = "2.9",
  ) {
    const panel = EPAPER_PANELS[size] ?? EPAPER_PANELS["2.9"];
    this.width = panel.width;
    this.hasRed = panel.red === true;
    this.fullMs = panel.fullMs ?? EPAPER_BUSY_MS.full;
    this.partialMs = panel.partialMs ?? EPAPER_BUSY_MS.partial;
    this.height = panel.height;
    this.rowBytes = Math.ceil(this.width / 8);
    this.bw = new Uint8Array(this.rowBytes * this.height).fill(0xff);
    this.red = new Uint8Array(this.rowBytes * this.height);
    this.panel = new Uint8Array(this.width * this.height).fill(1);
    this.xRange = [0, this.rowBytes - 1];
    this.yRange = [0, this.height - 1];
    this.setBusy(false);
    const { rst } = pins;
    if (rst)
      runner.onArduinoPin((p, high) => {
        if (p === rst && !high) this.reset(true);
      });
  }

  /** Whether BUSY is HIGH (the controller ignores commands then, so drivers wait on it). */
  get busy(): boolean {
    return this.runner.cpu.cycles < this.busyUntil;
  }

  /** Whether the shown pixel at (x, y) is white. */
  white(x: number, y: number): boolean {
    return this.panel[y * this.width + x] === 1;
  }

  /** One SPI byte from the sketch. The module has no MISO, so it never answers. */
  readonly transfer: SPIDevice = (byte) => {
    if (drivenLevel(this.runner, this.pins.cs ?? "low") !== false) return 0xff;
    if (this.sleeping) return 0xff;
    if (drivenLevel(this.runner, this.pins.dc ?? "high") === false) this.startCommand(byte);
    else this.data(byte);
    return 0xff;
  };

  private startCommand(byte: number): void {
    this.command = byte;
    this.params = [];
    if (byte === SW_RESET) this.reset(false);
    else if (byte === MASTER_ACTIVATION) this.activate();
  }

  private data(byte: number): void {
    const cmd = this.command;
    if (cmd === WRITE_BW || cmd === WRITE_RED) {
      this.writeRam(cmd === WRITE_BW ? this.bw : this.red, byte);
      return;
    }
    const p = this.params;
    p.push(byte);
    if (cmd === DATA_ENTRY) this.entry = byte & 0x07;
    else if (cmd === RAM_X_RANGE && p.length === 2) {
      this.xRange = [p[0]! & 0x3f, p[1]! & 0x3f];
    } else if (cmd === RAM_Y_RANGE && p.length === 4) {
      this.yRange = [(p[0]! | (p[1]! << 8)) & 0x1ff, (p[2]! | (p[3]! << 8)) & 0x1ff];
    } else if (cmd === RAM_X_COUNTER && p.length === 1) this.x = byte & 0x3f;
    else if (cmd === RAM_Y_COUNTER && p.length === 2) this.y = (p[0]! | (p[1]! << 8)) & 0x1ff;
    else if (cmd === UPDATE_CONTROL_1 && p.length === 1) this.update1 = byte;
    else if (cmd === UPDATE_CONTROL_2) this.update2 = byte;
    else if (cmd === DEEP_SLEEP && p.length === 1 && (byte & 0x03) !== 0) this.sleeping = true;
  }

  /** Write one RAM byte at the address counter, then step it as the data entry mode says. */
  private writeRam(ram: Uint8Array, byte: number): void {
    if (this.x < this.rowBytes && this.y < this.height) ram[this.y * this.rowBytes + this.x] = byte;
    const xUp = (this.entry & 0x01) !== 0;
    const yUp = (this.entry & 0x02) !== 0;
    const yFirst = (this.entry & 0x04) !== 0;
    const stepX = () => {
      const [start, end] = xUp ? this.xRange : [this.xRange[1], this.xRange[0]];
      if (this.x === end) {
        this.x = start;
        return true;
      }
      this.x += xUp ? 1 : -1;
      return false;
    };
    const stepY = () => {
      const [start, end] = yUp ? this.yRange : [this.yRange[1], this.yRange[0]];
      if (this.y === end) {
        this.y = start;
        return true;
      }
      this.y += yUp ? 1 : -1;
      return false;
    };
    if (yFirst) {
      if (stepY()) stepX();
    } else if (stepX()) stepY();
  }

  /** Master Activation: run the update sequence that Display Update Control 2 selects. */
  private activate(): void {
    if (!(this.update2 & UPDATE_DISPLAY)) {
      this.setBusy(true, ms(EPAPER_BUSY_MS.reset));
      return;
    }
    // Display Update Control 1, B/W RAM option (A[3:0]): 0 normal, 4 bypass as 0, 8 inverse.
    // Red RAM option (A[7:4]) likewise.
    const apply = (option: number, bit: number) =>
      option === 4 ? 0 : option === 8 ? bit ^ 1 : bit;
    const option = this.update1 & 0x0f;
    const redOption = this.update1 >> 4;
    // Display Mode 2 (partial) on a B/W panel: the waveform compares the new image (B/W RAM)
    // with the old one (RED RAM) and drives only pixels whose bits differ; the rest keep what
    // they show. B/W/R panels have no partial waveform and use RED RAM as the red layer.
    const partial = !this.hasRed && (this.update2 & UPDATE_MODE_2) !== 0;
    for (let y = 0; y < this.height; y++)
      for (let x = 0; x < this.width; x++) {
        const i = y * this.rowBytes + (x >> 3);
        const shift = 7 - (x & 7);
        const raw = ((this.bw[i] ?? 0xff) >> shift) & 1;
        if (partial && raw === (((this.red[i] ?? 0) >> shift) & 1)) continue;
        const bw = apply(option, raw);
        const red = this.hasRed && apply(redOption, ((this.red[i] ?? 0) >> shift) & 1) === 1;
        this.panel[y * this.width + x] = red ? EPAPER_CODE.red : bw;
      }
    this.refreshes++;
    this.setBusy(true, ms(partial ? this.partialMs : this.fullMs));
  }

  /** RST LOW (hardware) or command 0x12 (software): registers to their defaults. */
  private reset(hardware: boolean): void {
    if (hardware) this.sleeping = false;
    this.command = -1;
    this.params = [];
    this.entry = 0x03;
    this.xRange = [0, this.rowBytes - 1];
    this.yRange = [0, this.height - 1];
    this.x = 0;
    this.y = 0;
    this.update1 = 0x00;
    this.update2 = 0xff;
    this.setBusy(true, ms(EPAPER_BUSY_MS.reset));
  }

  private setBusy(high: boolean, cycles = 0): void {
    const generation = ++this.generation;
    const { busy } = this.pins;
    this.busyUntil = high ? this.runner.cpu.cycles + cycles : 0;
    if (busy) this.runner.setPin(busy, high);
    if (!high) return;
    this.runner.cpu.addClockEvent(() => {
      if (generation === this.generation) this.setBusy(false);
    }, cycles);
  }
}
