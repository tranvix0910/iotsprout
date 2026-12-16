import type { PartDef } from "../types";
import { board, chip, header, hole, row, svg, text } from "./art";

const WIDTH = 150;
const HEIGHT = 90;
const pins = row(
  [
    ["32K", "digital"],
    ["SQW", "digital"],
    ["SCL", "digital"],
    ["SDA", "digital"],
    ["VCC", "power"],
    ["GND", "ground"],
  ],
  { x: 0, y: 20 },
  "y",
);

/**
 * DS3231 real-time clock module (ZS-042 layout) on I2C at 0x68, with two alarms and a
 * temperature sensor. SQW is INT/SQW: the alarm interrupt (active LOW) or a square wave.
 */
export const ds3231: PartDef = {
  type: "ds3231",
  element: "iotsprout-ds3231",
  label: "Real-time clock (DS3231)",
  keywords: "rtc clock time date alarm temperature i2c rtclib",
  group: "communication",
  width: WIDTH,
  height: HEIGHT,
  pins,
  behaviors: [],
  defaults: { initTime: "now", temperature: 25 },
  model: "ds3231",
  draw: () =>
    svg(
      WIDTH,
      HEIGHT,
      board(WIDTH, HEIGHT, "#1c4f8f") +
        hole(WIDTH - 10, 10, 3.5) +
        hole(WIDTH - 10, HEIGHT - 10, 3.5) +
        chip(28, 30, 30, 22, "DS3231") +
        chip(30, 62, 14, 10, "") +
        // CR2032 holder on the back, seen through the board.
        `<circle cx="100" cy="45" r="28" fill="#c9ccd1" stroke="#7d828a" stroke-width="2"/>` +
        text(100, 43, "CR2032", 7, "#2a2f36") +
        text(100, 53, "3V", 7, "#2a2f36") +
        header(pins, "left"),
    ),
};
