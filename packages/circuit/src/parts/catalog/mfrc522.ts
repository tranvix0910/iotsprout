import type { PartDef } from "../types";
import { PCB_BLUE, board, chip, header, hole, row, svg, text } from "./art";

const WIDTH = 160;
const HEIGHT = 230;
const pins = row(
  [
    ["SDA", "digital"],
    ["SCK", "digital"],
    ["MOSI", "digital"],
    ["MISO", "digital"],
    ["IRQ", "digital"],
    ["GND", "ground"],
    ["RST", "digital"],
    ["3.3V", "power"],
  ],
  { x: 40, y: HEIGHT },
);

/** Turns of the PCB antenna coil, outermost first. */
const coil = [0, 5, 10, 15]
  .map(
    (i) =>
      `<rect x="${14 + i}" y="${14 + i}" width="${WIDTH - 28 - 2 * i}" height="${132 - 2 * i}" rx="${10 - i / 2}" fill="none" stroke="#c9a54a" stroke-width="2"/>`,
  )
  .join("");

/**
 * The blue RC522 module: an NXP MFRC522 13.56 MHz reader with its PCB antenna, on SPI (SDA is
 * the chip select). Its 8-pin header is SDA, SCK, MOSI, MISO, IRQ, GND, RST, 3.3V. A MIFARE
 * Classic 1K card is drawn on the antenna while the `card` prop puts one there.
 */
export const mfrc522: PartDef = {
  type: "mfrc522",
  element: "iotsprout-mfrc522",
  label: "RFID reader (RC522) with card",
  keywords: "rfid nfc mfrc522 rc522 mifare classic card tag 13.56 mhz reader spi",
  group: "communication",
  width: WIDTH,
  height: HEIGHT,
  pins,
  behaviors: [],
  defaults: { card: false, uid: "DE AD BE EF" },
  model: "mfrc522",
  live: { card: false, uid: "" },
  draw: () =>
    svg(
      WIDTH,
      HEIGHT,
      board(WIDTH, HEIGHT, PCB_BLUE) +
        hole(8, 8, 3.5) +
        hole(WIDTH - 8, 8, 3.5) +
        hole(22, HEIGHT - 52, 3.5) +
        hole(WIDTH - 22, HEIGHT - 52, 3.5) +
        coil +
        chip(WIDTH / 2 - 16, 156, 32, 32, "RC522") +
        text(WIDTH / 2, 152, "13.56MHz", 5) +
        // The card lies over the antenna, its UID printed on it.
        `<g data-show="card" style="display:none">` +
        `<rect x="20" y="30" width="120" height="76" rx="6" fill="#f4f4f0" stroke="#9aa0a8"/>` +
        `<rect x="28" y="40" width="46" height="6" rx="2" fill="#2a7de1"/>` +
        text(80, 70, "MIFARE Classic 1K", 7, "#24272b") +
        `<text x="80" y="88" font-size="8" text-anchor="middle" fill="#24272b" font-family="monospace" data-text="uid"></text>` +
        `</g>` +
        header(pins, "bottom"),
    ),
};
