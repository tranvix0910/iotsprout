import type { PartDef, PinDef } from "../types";
import { PCB_BLUE, board, header, hole, row, screen, svg, text } from "./art";

// Waveshare-style SPI e-paper modules: an 8-pin header (VCC, GND, DIN, CLK, CS, DC, RST, BUSY)
// and a B/W panel driven by an SSD1680-family controller. Drawn upright at one CSS pixel per
// panel pixel, so the panel's RAM layout (sources across, gate lines down) is what you see.

const PINS: [string, PinDef["kind"]][] = [
  ["VCC", "power"],
  ["GND", "ground"],
  ["DIN", "digital"],
  ["CLK", "digital"],
  ["CS", "digital"],
  ["DC", "digital"],
  ["RST", "digital"],
  ["BUSY", "digital"],
];

function epaper(
  type: string,
  size: "1.54" | "2.13" | "2.9",
  panel: { w: number; h: number },
): PartDef {
  const width = Math.ceil((panel.w + 28) / 10) * 10;
  const height = Math.ceil((panel.h + 70) / 10) * 10;
  const pins = row(PINS, { x: Math.round((width / 2 - 35) / 10) * 10, y: height });
  const px = Math.round((width - panel.w) / 2);
  const py = 22;
  return {
    type,
    element: `iotsprout-${type}`,
    label: `E-paper ${size}" (SPI)`,
    keywords: "e-ink epd display waveshare ssd1680 spi",
    group: "displays",
    width,
    height,
    pins,
    behaviors: [],
    defaults: { size },
    model: "epaper",
    draw: () =>
      svg(
        width,
        height,
        board(width, height, PCB_BLUE) +
          hole(8, 8) +
          hole(width - 8, 8) +
          hole(8, height - 8) +
          hole(width - 8, height - 8) +
          // Glass with a thin black frame, the panel's ribbon below it.
          `<rect x="${px - 4}" y="${py - 4}" width="${panel.w + 8}" height="${panel.h + 8}" fill="#cfd2cc" stroke="#3a3d40"/>` +
          screen(px, py, panel.w, panel.h, panel.w, panel.h) +
          `<rect x="${width / 2 - 18}" y="${py + panel.h + 4}" width="36" height="10" fill="#c58a2b"/>` +
          text(width / 2, py + panel.h + 26, `${size}inch e-Paper`, 7) +
          header(pins, "bottom"),
      ),
  };
}

export const epaper154 = epaper("epaper-154", "1.54", { w: 200, h: 200 });
export const epaper213 = epaper("epaper-213", "2.13", { w: 122, h: 250 });
export const epaper290 = epaper("epaper-290", "2.9", { w: 128, h: 296 });
