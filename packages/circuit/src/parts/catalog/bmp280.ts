import type { PartDef } from "../types";
import { board, chip, header, hole, row, svg, text } from "./art";

const WIDTH = 70;
const HEIGHT = 70;
const pins = row(
  [
    ["VCC", "power"],
    ["GND", "ground"],
    ["SCL", "digital"],
    ["SDA", "digital"],
    ["CSB", "digital"],
    ["SDO", "digital"],
  ],
  { x: 10, y: 0 },
);

/**
 * GY-BMP280 pressure and temperature module. I2C on SDA/SCL (0x76, or 0x77 with SDO tied to
 * VCC), or SPI with SCL = SCK, SDA = MOSI, SDO = MISO and CSB = chip select.
 */
export const bmp280: PartDef = {
  type: "bmp280",
  element: "iotsprout-bmp280",
  label: "Pressure sensor (BMP280)",
  keywords: "barometer pressure temperature altitude weather bosch i2c spi",
  group: "sensors",
  width: WIDTH,
  height: HEIGHT,
  pins,
  behaviors: [],
  defaults: { temperature: 22, pressure: 1013.25 },
  model: "bmp280",
  draw: () =>
    svg(
      WIDTH,
      HEIGHT,
      board(WIDTH, HEIGHT, "#5a2b86") +
        hole(9, HEIGHT - 9, 3.5) +
        hole(WIDTH - 9, HEIGHT - 9, 3.5) +
        // The sensor's 2.0 x 2.5 mm metal lid with its vent hole.
        `<rect x="27" y="38" width="16" height="13" rx="1" fill="#c9ccd1" stroke="#8a8f96"/>` +
        `<circle cx="39" cy="41.5" r="1.2" fill="#55595f"/>` +
        chip(14, 40, 9, 7, "") +
        text(WIDTH / 2, 62, "BMP280", 6) +
        header(pins, "top"),
    ),
};
