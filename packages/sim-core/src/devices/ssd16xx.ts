import { EpaperController, type EpdHost, type EpdPins } from "./epaper";

/** Colours an e-paper pixel can show. */
export type EpdColor = "white" | "black" | "red" | "green" | "blue" | "yellow" | "orange";

/** One SSD16xx panel: the glass size, how it is wired to the controller RAM, and its timing. */
export interface Ssd16xxPanel {
  name: string;
  /** Source (column) lines on the glass and gate (row) lines. */
  sources: number;
  gates: number;
  /** Controller RAM size: sources (a multiple of 8) and gates. */
  ramSources: number;
  ramGates: number;
  /**
   * First RAM byte the glass is wired to, in the X (source) direction. Module wiring, taken from
   * Adafruit's panel definitions (`_xram_offset`): 1 for the 2.13" B/W/R RW and 2.9" B/W BN
   * modules, 0 for the others.
   */
  xOffset: number;
  color: "bw" | "bwr";
  /**
   * How the glass is mounted on the module, as a quarter-turn count in Adafruit GFX terms
   * (the rotation Adafruit's panel class sets in begin(): 3 on the 1.54" D67, 1 on the 4.2" BN,
   * 0 on the others). `pixel()` shows the module the way that rotation draws it.
   */
  rotation: 0 | 1 | 3;
  /** BUSY time of a full refresh, and of a partial (Display Mode 2) one on B/W panels. */
  fullMs: number;
  partialMs?: number;
}

// Refresh times are Waveshare's published figures for each module (wiki "Refresh time"):
// 1.54" B/W 2 s, 2.13" B/W/R 15 s, 2.9" B/W 3 s, 2.9" B/W/R 14 s, 4.2" B/W 5 s. The 2.13" B/W
// figure is not published; 2 s is assumed like the 1.54". Partial refresh times are not
// published for these modules; 0.4 s is the 7.5" panel's published figure, used as a stand-in.
const PARTIAL_MS = 400;
export const SSD16XX_PANELS = {
  /** 1.54" 200x200 B/W (SSD1681). */
  "epd-154-bw": {
    name: '1.54" B/W',
    sources: 200,
    gates: 200,
    ramSources: 200,
    ramGates: 200,
    xOffset: 0,
    color: "bw",
    rotation: 3,
    fullMs: 2000,
    partialMs: PARTIAL_MS,
  },
  /** 2.13" 250x122 B/W (SSD1680). */
  "epd-213-bw": {
    name: '2.13" B/W',
    sources: 122,
    gates: 250,
    ramSources: 176,
    ramGates: 296,
    xOffset: 0,
    color: "bw",
    rotation: 0,
    fullMs: 2000,
    partialMs: PARTIAL_MS,
  },
  /** 2.13" 250x122 B/W/red (SSD1680). */
  "epd-213-bwr": {
    name: '2.13" B/W/R',
    sources: 122,
    gates: 250,
    ramSources: 176,
    ramGates: 296,
    xOffset: 1,
    color: "bwr",
    rotation: 0,
    fullMs: 15000,
  },
  /** 2.9" 296x128 B/W (SSD1680). */
  "epd-290-bw": {
    name: '2.9" B/W',
    sources: 128,
    gates: 296,
    ramSources: 176,
    ramGates: 296,
    xOffset: 1,
    color: "bw",
    rotation: 0,
    fullMs: 3000,
    partialMs: PARTIAL_MS,
  },
  /** 2.9" 296x128 B/W/red (SSD1680). */
  "epd-290-bwr": {
    name: '2.9" B/W/R',
    sources: 128,
    gates: 296,
    ramSources: 176,
    ramGates: 296,
    xOffset: 0,
    color: "bwr",
    rotation: 0,
    fullMs: 14000,
  },
  /** 4.2" 400x300 B/W (SSD1619). */
  "epd-420-bw": {
    name: '4.2" B/W',
    sources: 400,
    gates: 300,
    ramSources: 400,
    ramGates: 300,
    xOffset: 0,
    color: "bw",
    rotation: 1,
    fullMs: 5000,
    partialMs: PARTIAL_MS,
  },
} satisfies Record<string, Ssd16xxPanel>;

export type Ssd16xxPanelId = keyof typeof SSD16XX_PANELS;

/** Short busy times the datasheets do not give: software reset and non-display sequences. */
const RESET_MS = 10;
const SEQUENCE_MS = 1;

/**
 * The Solomon Systech SSD16xx e-paper controller family (SSD1680, SSD1681, SSD1619 share this
 * command set). Two 1-bit image RAMs: B/W RAM (0x24, 1 = white) and RED RAM (0x26, 1 = red),
 * written through an address counter that follows the data entry mode (0x11: X/Y increment or
 * decrement, AM chooses which advances first) inside the RAM window (0x44/0x45), starting at
 * 0x4E/0x4F. Display Update Control 1 (0x21) can invert or bypass either RAM. Master
 * Activation (0x20) runs the sequence chosen with 0x22; when it includes a display stage the
 * glass shows the RAM after the panel's refresh time, with BUSY HIGH until then. SW reset
 * (0x12) restores the registers but keeps RAM; deep sleep (0x10) holds BUSY HIGH and ignores
 * the bus until a hardware reset.
 *
 * Display Mode 2 (0x22 bit 3, e.g. 0xFF or 0xCF) on a B/W panel is the partial refresh: the
 * RED RAM holds the previous image and only pixels whose new and old bits differ are driven,
 * so a pixel whose old bit was written wrong keeps its stale colour, as on the real panel.
 * shortcut: LUT bytes (0x32) and the gate count (0x01) are stored but do not change the
 * picture; grey levels are not modelled.
 */
export class Ssd16xx extends EpaperController {
  readonly panel: Ssd16xxPanel;
  readonly bwRam: Uint8Array;
  readonly redRam: Uint8Array;
  /** What the glass shows, per panel pixel (source + gate · sources). */
  readonly glass: Uint8Array;
  /** Pixels that changed in the last refresh. */
  changed = 0;
  sleeping = false;
  lut: number[] = [];
  private readonly row: number;
  private entry = 0x03;
  private xs = 0;
  private xe = 0;
  private ys = 0;
  private ye = 0;
  private x = 0;
  private y = 0;
  private ctrl1 = 0;
  private sequence = 0xff;
  private gateCount = 0;

  constructor(
    host: EpdHost,
    pins: EpdPins,
    panel: Ssd16xxPanel | Ssd16xxPanelId,
    /** Multiplies every busy time; tests use a small value to keep runs short. */
    private readonly timeScale = 1,
  ) {
    super(host, pins, true);
    this.panel = typeof panel === "string" ? SSD16XX_PANELS[panel] : panel;
    this.row = this.panel.ramSources / 8;
    this.bwRam = new Uint8Array(this.row * this.panel.ramGates).fill(0xff);
    this.redRam = new Uint8Array(this.row * this.panel.ramGates);
    this.glass = new Uint8Array(this.panel.sources * this.panel.gates); // 0 = white
    this.resetState();
  }

  /** Colour shown at a source/gate position of the glass. */
  colorAt(source: number, gate: number): EpdColor {
    const v = this.glass[gate * this.panel.sources + source];
    return v === 1 ? "black" : v === 2 ? "red" : "white";
  }

  /** Module size as it is viewed upright: [width, height]. */
  get size(): [number, number] {
    const { gates, sources, rotation } = this.panel;
    return rotation === 0 ? [gates, sources] : [sources, gates];
  }

  /**
   * Colour at (x, y) of the module viewed upright. With rotation 0, x runs along the gates
   * from the last one and y along the sources (Adafruit EPD's RAM layout); the panel's
   * rotation turns that view the way Adafruit GFX does.
   */
  pixel(x: number, y: number): EpdColor {
    const { gates, sources, rotation } = this.panel;
    let rx = x;
    let ry = y;
    if (rotation === 1) [rx, ry] = [gates - 1 - y, x];
    else if (rotation === 3) [rx, ry] = [y, sources - 1 - x];
    return this.colorAt(ry, gates - 1 - rx);
  }

  protected resetState(): void {
    this.sleeping = false;
    this.entry = 0x03;
    this.xs = 0;
    this.xe = this.row - 1;
    this.ys = 0;
    this.ye = this.panel.ramGates - 1;
    this.x = 0;
    this.y = 0;
    this.ctrl1 = 0;
    this.sequence = 0xff;
    this.gateCount = this.panel.ramGates;
  }

  protected onCommand(cmd: number): void {
    if (this.sleeping) return;
    if (cmd === 0x12) {
      this.resetState();
      this.startBusy(RESET_MS * this.timeScale);
    } else if (cmd === 0x20) this.activate();
    else if (cmd === 0x32) this.lut = [];
  }

  protected onData(byte: number, i: number): void {
    if (this.sleeping) return;
    const p = this.params;
    switch (this.command) {
      case 0x01:
        if (i === 1) this.gateCount = (p[0]! | ((p[1]! & 1) << 8)) + 1;
        return;
      case 0x10:
        if (byte & 0x03) {
          this.sleeping = true;
          this.holdBusy();
        }
        return;
      case 0x11:
        this.entry = byte & 0x07;
        return;
      case 0x21:
        if (i === 0) this.ctrl1 = byte;
        return;
      case 0x22:
        this.sequence = byte;
        return;
      case 0x24:
      case 0x26:
        return this.writeRam(this.command === 0x24 ? this.bwRam : this.redRam, byte);
      case 0x32:
        if (this.lut.length < 256) this.lut.push(byte);
        return;
      case 0x44:
        if (i === 0) this.xs = byte & 0x3f;
        else if (i === 1) this.xe = byte & 0x3f;
        return;
      case 0x45:
        if (i === 1) this.ys = p[0]! | ((p[1]! & 1) << 8);
        else if (i === 3) this.ye = p[2]! | ((p[3]! & 1) << 8);
        return;
      case 0x4e:
        if (i === 0) this.x = byte & 0x3f;
        return;
      case 0x4f:
        if (i === 0) this.y = byte;
        else if (i === 1) this.y = p[0]! | ((p[1]! & 1) << 8);
        return;
    }
  }

  /** Number of gate lines set with Driver Output Control (0x01). */
  get gates(): number {
    return this.gateCount;
  }

  private writeRam(ram: Uint8Array, byte: number): void {
    if (this.x < this.row && this.y < this.panel.ramGates) ram[this.y * this.row + this.x] = byte;
    const am = (this.entry & 0x04) !== 0;
    const stepX = () => {
      if (this.x === this.xe) {
        this.x = this.xs;
        return true;
      }
      this.x += this.entry & 0x01 ? 1 : -1;
      this.x &= 0x3f;
      return false;
    };
    const stepY = () => {
      if (this.y === this.ye) {
        this.y = this.ys;
        return true;
      }
      this.y += this.entry & 0x02 ? 1 : -1;
      this.y &= 0x1ff;
      return false;
    };
    if (am) {
      if (stepY()) stepX();
    } else if (stepX()) stepY();
  }

  private activate(): void {
    const seq = this.sequence;
    if (!(seq & 0x04)) {
      this.startBusy(SEQUENCE_MS * this.timeScale);
      return;
    }
    const partial = (seq & 0x08) !== 0 && this.panel.color === "bw" && !!this.panel.partialMs;
    const ms = partial ? this.panel.partialMs! : this.panel.fullMs;
    this.startBusy(ms * this.timeScale, () => this.refresh(partial));
  }

  private bit(ram: Uint8Array, option: number, s: number, g: number): number {
    const rx = s + this.panel.xOffset * 8;
    const v = ((ram[g * this.row + (rx >> 3)] ?? 0) >> (7 - (rx & 7))) & 1;
    if (option === 0x4) return 0; // bypass RAM content as 0
    return option === 0x8 ? v ^ 1 : v; // inverse, or normal
  }

  private refresh(partial: boolean): void {
    const { sources, gates } = this.panel;
    const bwOpt = this.ctrl1 & 0x0f;
    const redOpt = this.ctrl1 >> 4;
    let changed = 0;
    for (let g = 0; g < gates; g++) {
      for (let s = 0; s < sources; s++) {
        const white = this.bit(this.bwRam, bwOpt, s, g);
        const red = this.bit(this.redRam, redOpt, s, g);
        const i = g * sources + s;
        let next: number;
        if (this.panel.color === "bwr") next = red ? 2 : white ? 0 : 1;
        else if (partial) next = white === red ? this.glass[i]! : white ? 0 : 1;
        else next = white ? 0 : 1;
        if (next !== this.glass[i]) changed++;
        this.glass[i] = next;
      }
    }
    this.changed = changed;
    this.refreshes++;
  }
}
