import type { PartDef } from "../types";
import { PCB_BLUE, board, header, hole, row, screen, svg } from "./art";

const WIDTH = 110;
const HEIGHT = 100;
const pins = row(
  [
    ["GND", "ground"],
    ["VCC", "power"],
    ["SCL", "digital"],
    ["SDA", "digital"],
  ],
  { x: 40, y: 0 },
);

/** The common 0.96" 128x64 SSD1306 module with a 4-pin I2C header (GND, VCC, SCL, SDA). */
export const ssd1306I2c: PartDef = {
  type: "ssd1306-i2c",
  element: "iotsprout-ssd1306-i2c",
  label: "OLED 128x64 (4-pin I2C)",
  keywords: "display screen graphics pixels ssd1306 0.96",
  group: "displays",
  width: WIDTH,
  height: HEIGHT,
  pins,
  behaviors: [],
  defaults: { address: 0x3c },
  model: "ssd1306-i2c",
  draw: () =>
    svg(
      WIDTH,
      HEIGHT,
      board(WIDTH, HEIGHT, PCB_BLUE) +
        hole(7, 7, 3.5) +
        hole(WIDTH - 7, 7, 3.5) +
        hole(7, HEIGHT - 7, 3.5) +
        hole(WIDTH - 7, HEIGHT - 7, 3.5) +
        `<rect x="5" y="26" width="${WIDTH - 10}" height="60" fill="#101418"/>` +
        screen(7, 32, 96, 48, 128, 64) +
        header(pins, "top"),
    ),
};
