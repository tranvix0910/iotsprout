import type { EpdHost, EpdPins } from "./epaper";
import { UcController } from "./epaper";
import type { EpdColor } from "./ssd16xx";

/** Colours of the 3-bit ACeP pixel codes with DDX = 1 (the default) and DDX = 0. */
const ACEP_DDX1: EpdColor[] = [
  "black",
  "white",
  "green",
  "blue",
  "red",
  "yellow",
  "orange",
  "white",
];
const ACEP_DDX0: EpdColor[] = [
  "blue",
  "green",
  "white",
  "black",
  "white",
  "orange",
  "yellow",
  "red",
];
/** Waveshare 5.65" (F) module: refresh time under 35 s; the bound is used. */
const ACEP_REFRESH_MS = 35000;

/**
 * The controller of the 5.65" 600x448 seven-colour ACeP panel (Waveshare 5.65" e-Paper (F)
 * specification). DTM1 takes two pixels per byte, high nibble first, each a 3-bit colour code
 * decoded with the DDX bit of CDI (bit 4); code 7 is "clean", shown as white. DRF refreshes the
 * whole panel; the controller has no partial window.
 */
export class Acep565 extends UcController {
  /** Colour code per pixel, row-major, as last written. */
  readonly ram: Uint8Array;
  /** What the glass shows: colour code per pixel, decoded at refresh. */
  readonly glass: EpdColor[];

  constructor(host: EpdHost, pins: EpdPins, timeScale = 1) {
    super(host, pins, 600, 448, timeScale);
    this.ram = new Uint8Array(600 * 448).fill(1);
    this.glass = Array<EpdColor>(600 * 448).fill("white");
    this.resetState();
  }

  protected defaultPsr(): number {
    return 0x0f;
  }
  protected defaultCdi(): number {
    return 0x37; // VBD 001, DDX 1, CDI 0111
  }
  protected refreshMs(): number {
    return ACEP_REFRESH_MS;
  }

  /** Colour at (x, y), row-major from the first pixel sent. */
  pixel(x: number, y: number): EpdColor {
    return this.glass[y * this.width + x]!;
  }

  protected writeData(command: number, byte: number): void {
    if (command !== 0x10) return;
    const w = Math.min(this.width, this.hres);
    const total = w * Math.min(this.height, this.vres);
    for (const code of [(byte >> 4) & 7, byte & 7]) {
      if (this.writeIndex >= total) return;
      const x = this.writeIndex % w;
      const y = Math.floor(this.writeIndex / w);
      this.ram[y * this.width + x] = code;
      this.writeIndex++;
    }
  }

  protected refresh(): void {
    const table = this.cdi & 0x10 ? ACEP_DDX1 : ACEP_DDX0;
    for (let i = 0; i < this.ram.length; i++) this.glass[i] = table[this.ram[i]!]!;
  }
}
