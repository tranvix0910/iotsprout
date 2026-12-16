import type { EpdHost, EpdPins } from "./epaper";
import { UcController } from "./epaper";
import type { EpdColor } from "./ssd16xx";

// Waveshare 7.5" V2 module figures: full refresh 4 s, partial refresh 0.4 s.
const UC8179_FULL_MS = 4000;
const UC8179_PARTIAL_MS = 400;

/**
 * An UltraChip UC8179 driving the 7.5" 800x480 B/W panel (Waveshare 7.5" e-Paper V2
 * specification). In KW mode (PSR KW/R = 1) DTM1 fills the OLD image and DTM2 the NEW one; in
 * KWR mode DTM1 is black/white and DTM2 red. DDX (CDI bits 1:0) sets the data polarity: with
 * the default 01 a 0 bit is black. N2OCP (CDI bit 3) copies NEW to OLD after each refresh.
 * PTL (0x90) sets a window in 8-pixel banks and lines; between PTIN (0x91) and PTOUT (0x92)
 * data goes into that window only and DRF refreshes it in the partial time, driving just the
 * pixels whose new and old bits differ. UD (PSR bit 3) and SHL (bit 2) mirror the scan.
 * shortcut: LUT registers, VCOM, border and the temperature sensor are not modelled; red is
 * decoded but the 7.5" B/W glass shows it as black.
 */
export class Uc8179 extends UcController {
  readonly oldRam: Uint8Array;
  readonly newRam: Uint8Array;
  /** What the glass shows, per pixel (source + gate · width): 0 white, 1 black. */
  readonly glass: Uint8Array;
  partialMode = false;
  /** Pixels that changed in the last refresh. */
  changed = 0;
  private window = { x0: 0, x1: 0, y0: 0, y1: 0 };
  private partialRefresh = false;

  constructor(host: EpdHost, pins: EpdPins, timeScale = 1) {
    super(host, pins, 800, 480, timeScale);
    const bytes = (800 / 8) * 480;
    this.oldRam = new Uint8Array(bytes);
    this.newRam = new Uint8Array(bytes);
    this.glass = new Uint8Array(800 * 480);
    this.resetState();
  }

  protected defaultPsr(): number {
    return 0x0f; // REG 0, KW/R 0, UD 1, SHL 1, SHD_N 1, RST_N 1
  }
  protected defaultCdi(): number {
    return 0x31;
  }

  protected resetState(): void {
    super.resetState();
    this.partialMode = false;
    this.window = { x0: 0, x1: this.width - 1, y0: 0, y1: this.height - 1 };
  }

  /** Colour at a source/gate position of the glass. */
  colorAt(source: number, gate: number): EpdColor {
    return this.glass[gate * this.width + source] ? "black" : "white";
  }

  /** Colour at (x, y) viewed upright: S0 on the left, G0 on the top line. */
  pixel(x: number, y: number): EpdColor {
    return this.colorAt(x, y);
  }

  protected refreshMs(): number {
    this.partialRefresh = this.partialMode;
    return this.partialMode ? UC8179_PARTIAL_MS : UC8179_FULL_MS;
  }

  protected onOtherCommand(cmd: number): void {
    if (cmd === 0x91) this.partialMode = true;
    else if (cmd === 0x92) this.partialMode = false;
  }

  protected onOtherData(byte: number, i: number): void {
    if (this.command !== 0x90 || i !== 8) return;
    const p = this.params;
    const w = (a: number) => ((p[a]! & 0x03) << 8) | p[a + 1]!;
    this.window = {
      x0: w(0) & ~7,
      x1: Math.min(this.width - 1, w(2) | 7),
      y0: w(4),
      y1: Math.min(this.height - 1, w(6)),
    };
  }

  private get kwMode(): boolean {
    return (this.psr & 0x10) !== 0;
  }

  /** The area data and refreshes cover: the partial window in partial mode, else TRES. */
  private area() {
    if (this.partialMode) return this.window;
    return {
      x0: 0,
      x1: Math.min(this.width, this.hres) - 1,
      y0: 0,
      y1: Math.min(this.height, this.vres) - 1,
    };
  }

  /** Glass position of data byte column `bx`, line `line`: [first source, gate]. */
  private place(bx: number, line: number): [number, number] {
    const ud = (this.psr & 0x08) !== 0;
    const gate = ud ? line : this.height - 1 - line;
    return [bx * 8, gate];
  }

  protected writeData(command: number, byte: number): void {
    const a = this.area();
    const perRow = (a.x1 - a.x0 + 1) / 8;
    const row = Math.floor(this.writeIndex / perRow);
    if (row > a.y1 - a.y0) return;
    const bx = a.x0 / 8 + (this.writeIndex % perRow);
    this.writeIndex++;
    const [s, g] = this.place(bx, a.y0 + row);
    // In KW mode DTM1 is OLD and DTM2 NEW; in KWR mode DTM1 is K/W (shown) and DTM2 red.
    const ram = command === 0x13 ? this.newRam : this.oldRam;
    ram[g * (this.width / 8) + s / 8] = byte;
  }

  protected refresh(): void {
    const a = this.partialRefresh ? this.window : this.area();
    const ddx = this.cdi & 0x03;
    const shl = (this.psr & 0x04) !== 0;
    let changed = 0;
    for (let line = a.y0; line <= a.y1; line++) {
      const [, g] = this.place(0, line);
      for (let x = a.x0; x <= a.x1; x++) {
        const i = g * (this.width / 8) + (x >> 3);
        const bit = (ram: Uint8Array) => ((ram[i]! >> (7 - (x & 7))) & 1) === 1;
        const source = shl ? x : this.width - 1 - x;
        const j = g * this.width + source;
        let black: boolean;
        if (this.kwMode) {
          const nw = bit(this.newRam);
          black = nw !== ((ddx & 1) === 1);
          if (this.partialRefresh && nw === bit(this.oldRam)) black = this.glass[j] === 1;
        } else {
          const red = bit(this.newRam) !== ((ddx & 2) === 2);
          black = red || bit(this.oldRam) !== ((ddx & 1) === 1);
        }
        const v = black ? 1 : 0;
        if (v !== this.glass[j]) changed++;
        this.glass[j] = v;
      }
    }
    this.changed = changed;
    if (this.kwMode && this.cdi & 0x08) this.oldRam.set(this.newRam);
  }
}
