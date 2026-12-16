import { CLOCK_HZ, type SPIDevice } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import { EPAPER_CODE, type EpaperPins } from "./epaper";
import { drivenLevel } from "./sevenSegment";

/** UltraChip-style panels: the 7.5" B/W (UC8179) and the 5.65" seven-colour ACeP. */
export const EPAPER_UC_PANELS = {
  "7.5": { width: 800, height: 480 },
  "5.65": { width: 600, height: 448 },
} as const;
export type EpaperUcSize = keyof typeof EPAPER_UC_PANELS;

/**
 * BUSY_N LOW times. Waveshare's published module figures: 7.5" V2 full refresh 4 s, partial
 * 0.4 s; 5.65" (F) refresh "< 35 s" (the bound is used). Power on/off is not specified; 20 ms.
 */
export const EPAPER_UC_BUSY_MS = { power: 20, full750: 4000, partial750: 400, acep: 35_000 };

const ms = (n: number) => Math.max(1, Math.round((n / 1000) * CLOCK_HZ));

/**
 * Command decoding shared by the UC8179 and the ACeP controller, which use the same numbers:
 * PSR 0x00, POF 0x02, PON 0x04, DSLP 0x07 (check code 0xA5), DTM1 0x10, DRF 0x12, DTM2 0x13,
 * CDI 0x50, TRES 0x61. D/C LOW marks a command. BUSY_N is LOW while the controller works and
 * it ignores the bus then. A refresh only changes the glass after PON (booster on). RST LOW
 * resets the registers and wakes the chip from deep sleep; the image stays.
 */
abstract class UcEpaper {
  readonly width: number;
  readonly height: number;
  /** What the glass shows: one EPAPER_CODE per pixel, row by row (1 = white). */
  readonly panel: Uint8Array;
  refreshes = 0;
  sleeping = false;
  powered = false;
  protected command = -1;
  protected params: number[] = [];
  protected psr = 0;
  protected cdi = 0;
  protected writeIndex = 0;
  private busyUntil = 0;
  private generation = 0;

  constructor(
    protected readonly runner: ModelRunner,
    protected readonly pins: EpaperPins,
    size: EpaperUcSize,
  ) {
    this.width = EPAPER_UC_PANELS[size].width;
    this.height = EPAPER_UC_PANELS[size].height;
    this.panel = new Uint8Array(this.width * this.height).fill(EPAPER_CODE.white);
    this.setBusy(false);
    const { rst } = pins;
    if (rst)
      runner.onArduinoPin((p, high) => {
        if (p === rst && !high) this.reset();
      });
  }

  get busy(): boolean {
    return this.runner.cpu.cycles < this.busyUntil;
  }

  /** Whether the shown pixel at (x, y) is white paper. */
  white(x: number, y: number): boolean {
    return this.panel[y * this.width + x] === EPAPER_CODE.white;
  }

  readonly transfer: SPIDevice = (byte) => {
    if (drivenLevel(this.runner, this.pins.cs ?? "low") !== false) return 0xff;
    if (this.sleeping || this.busy) return 0xff;
    if (drivenLevel(this.runner, this.pins.dc ?? "high") === false) this.startCommand(byte);
    else this.data(byte);
    return 0xff;
  };

  protected abstract refreshMs(): number;
  protected abstract refresh(): void;
  protected abstract writeData(command: number, byte: number): void;
  protected abstract defaults(): void;

  protected otherCommand(cmd: number): void {
    void cmd;
  }
  protected otherData(byte: number, i: number): void {
    void byte;
    void i;
  }

  private startCommand(cmd: number): void {
    this.command = cmd;
    this.params = [];
    this.writeIndex = 0;
    if (cmd === 0x04 || cmd === 0x02) {
      this.powered = cmd === 0x04;
      this.setBusy(true, ms(EPAPER_UC_BUSY_MS.power));
    } else if (cmd === 0x12) {
      const run = this.powered;
      const time = this.refreshMs();
      if (run) {
        this.refresh();
        this.refreshes++;
      }
      this.setBusy(true, ms(time));
    } else this.otherCommand(cmd);
  }

  private data(byte: number): void {
    const cmd = this.command;
    if (cmd === 0x10 || cmd === 0x13) return this.writeData(cmd, byte);
    this.params.push(byte);
    const i = this.params.length - 1;
    if (cmd === 0x00 && i === 0) this.psr = byte;
    else if (cmd === 0x50 && i === 0) this.cdi = byte;
    else if (cmd === 0x07 && byte === 0xa5) {
      this.sleeping = true;
      this.powered = false;
    } else this.otherData(byte, i);
  }

  private reset(): void {
    this.sleeping = false;
    this.powered = false;
    this.command = -1;
    this.params = [];
    this.defaults();
    this.setBusy(false);
  }

  private setBusy(busy: boolean, cycles = 0): void {
    const generation = ++this.generation;
    this.busyUntil = busy ? this.runner.cpu.cycles + cycles : 0;
    if (this.pins.busy) this.runner.setPin(this.pins.busy, !busy); // BUSY_N
    if (!busy) return;
    this.runner.cpu.addClockEvent(() => {
      if (generation === this.generation) this.setBusy(false);
    }, cycles);
  }
}

/**
 * A UC8179 driving the 7.5" 800x480 B/W panel (Waveshare 7.5" e-Paper V2 specification). In KW
 * mode (PSR KW/R, bit 4) DTM1 fills the OLD image and DTM2 the NEW one; in KWR mode DTM1 is
 * black/white and DTM2 red, which this B/W glass shows as black. DDX (CDI bits 1:0) sets the
 * data polarity: with the default 01 a 0 bit is black in KW mode. N2OCP (CDI bit 3) copies NEW
 * to OLD after a refresh. PTL (0x90) sets a window in 8-pixel banks and lines; between PTIN
 * (0x91) and PTOUT (0x92) data fills only that window, and DRF refreshes it in the partial time,
 * driving only pixels whose new and old bits differ, as the waveform does. UD (PSR bit 3)
 * selects the gate scan direction: 1 sends the top line first.
 * shortcut: LUT registers, VCOM, border and the temperature sensor are not modelled.
 */
export class Uc8179 extends UcEpaper {
  readonly oldRam = new Uint8Array((800 / 8) * 480);
  readonly newRam = new Uint8Array((800 / 8) * 480);
  partialMode = false;
  /** Pixels that changed in the last refresh. */
  changed = 0;
  /** The PTL window, clamped to the panel; undefined when it is empty or off the panel. */
  private window: { x0: number; x1: number; y0: number; y1: number } | undefined = {
    x0: 0,
    x1: 799,
    y0: 0,
    y1: 479,
  };

  constructor(runner: ModelRunner, pins: EpaperPins = {}) {
    super(runner, pins, "7.5");
    this.defaults();
  }

  protected defaults(): void {
    this.psr = 0x0f;
    this.cdi = 0x31;
    this.partialMode = false;
    this.window = { x0: 0, x1: this.width - 1, y0: 0, y1: this.height - 1 };
  }

  protected refreshMs(): number {
    return this.partialMode ? EPAPER_UC_BUSY_MS.partial750 : EPAPER_UC_BUSY_MS.full750;
  }

  protected otherCommand(cmd: number): void {
    if (cmd === 0x91) this.partialMode = true;
    else if (cmd === 0x92) this.partialMode = false;
  }

  protected otherData(_byte: number, i: number): void {
    if (this.command !== 0x90 || i !== 8) return;
    const p = this.params;
    const word = (a: number) => ((p[a]! & 0x03) << 8) | p[a + 1]!;
    // The specification requires HRED > HRST and VRED > VRST. A reversed window, or one that
    // starts off the panel, selects nothing; one that runs past the edge stops at it.
    const x0 = word(0) & ~7;
    const y0 = word(4);
    const x1 = Math.min(this.width - 1, word(2) | 7);
    const y1 = Math.min(this.height - 1, word(6));
    this.window =
      x0 < this.width && y0 < this.height && x1 >= x0 && y1 >= y0 ? { x0, x1, y0, y1 } : undefined;
  }

  private area() {
    return this.partialMode
      ? this.window
      : { x0: 0, x1: this.width - 1, y0: 0, y1: this.height - 1 };
  }

  private empty = { x0: 0, x1: -1, y0: 0, y1: -1 };

  /** Panel row of data line `line`: UD = 1 scans G0 (top) first. */
  private rowOf(line: number): number {
    return this.psr & 0x08 ? line : this.height - 1 - line;
  }

  protected writeData(command: number, byte: number): void {
    const a = this.area();
    if (!a) return;
    const perRow = (a.x1 - a.x0 + 1) / 8;
    const line = Math.floor(this.writeIndex / perRow);
    if (line > a.y1 - a.y0) return;
    const bx = a.x0 / 8 + (this.writeIndex % perRow);
    this.writeIndex++;
    const ram = command === 0x13 ? this.newRam : this.oldRam;
    ram[this.rowOf(a.y0 + line) * (this.width / 8) + bx] = byte;
  }

  protected refresh(): void {
    const a = this.area() ?? this.empty;
    const kw = (this.psr & 0x10) !== 0;
    const ddx = this.cdi & 0x03;
    const partial = this.partialMode;
    let changed = 0;
    for (let line = a.y0; line <= a.y1; line++) {
      const y = this.rowOf(line);
      for (let x = a.x0; x <= a.x1; x++) {
        const i = y * (this.width / 8) + (x >> 3);
        const bit = (ram: Uint8Array) => ((ram[i]! >> (7 - (x & 7))) & 1) === 1;
        const j = y * this.width + x;
        let black: boolean;
        if (kw) {
          const now = bit(this.newRam);
          black = now !== ((ddx & 1) === 1);
          if (partial && now === bit(this.oldRam)) black = this.panel[j] === EPAPER_CODE.black;
        } else {
          const red = bit(this.newRam) !== ((ddx & 2) === 2);
          black = red || bit(this.oldRam) !== ((ddx & 1) === 1);
        }
        const v = black ? EPAPER_CODE.black : EPAPER_CODE.white;
        if (v !== this.panel[j]) changed++;
        this.panel[j] = v;
      }
    }
    this.changed = changed;
    if (kw && this.cdi & 0x08) this.oldRam.set(this.newRam);
  }
}

// 3-bit ACeP pixel codes, from the Waveshare 5.65inch e-Paper (F) Specification, section 6-1-8
// "R10H (DTM1): Data Start Transmission 1", KPixel[2:0] table (page 11), with its two columns
// "DDX=1 (Default)" and "DDX=0". DDX is bit 4 of CDI (section 6-1-17, R50H). The "Clean" code
// (7 with DDX = 1, 4 with DDX = 0) is shown as white paper.
const { black, white, green, blue, red, yellow, orange } = EPAPER_CODE;
const ACEP_DDX1 = [black, white, green, blue, red, yellow, orange, white];
const ACEP_DDX0 = [blue, green, white, black, white, orange, yellow, red];

/**
 * The controller of the 5.65" 600x448 seven-colour ACeP panel (Waveshare 5.65" e-Paper (F)
 * specification). DTM1 takes two pixels per byte, high nibble first, each a 3-bit colour code
 * decoded with the DDX bit of CDI (bit 4, default 1). DRF refreshes the whole panel; the
 * controller has no partial window.
 */
export class Acep565 extends UcEpaper {
  /** Colour code per pixel as last written. */
  readonly ram: Uint8Array;

  constructor(runner: ModelRunner, pins: EpaperPins = {}) {
    super(runner, pins, "5.65");
    this.ram = new Uint8Array(this.width * this.height).fill(1);
    this.defaults();
  }

  protected defaults(): void {
    this.psr = 0x0f;
    this.cdi = 0x37;
  }

  protected refreshMs(): number {
    return EPAPER_UC_BUSY_MS.acep;
  }

  protected writeData(command: number, byte: number): void {
    if (command !== 0x10) return;
    for (const code of [(byte >> 4) & 7, byte & 7]) {
      if (this.writeIndex >= this.ram.length) return;
      this.ram[this.writeIndex++] = code;
    }
  }

  protected refresh(): void {
    const table = this.cdi & 0x10 ? ACEP_DDX1 : ACEP_DDX0;
    for (let i = 0; i < this.ram.length; i++) this.panel[i] = table[this.ram[i]!]!;
  }
}
