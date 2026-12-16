import type { PartDef } from "../types";
import { PCB_BLUE, board, chip, header, hole, led, row, svg, text } from "./art";

const WIDTH = 130;
const HEIGHT = 50;
const pins = row(
  [
    ["VCC", "power"],
    ["GND", "ground"],
    ["DO", "digital"],
    ["AO", "analog"],
  ],
  { x: WIDTH, y: 10 },
  "y",
);

/**
 * Photodiode light sensor module: a BPW34-class photodiode whose photocurrent through a load
 * resistor gives AO (proportional to lux), and an LM393 comparator whose DO goes LOW above the
 * trimmer's `threshold` volts.
 */
export const photodiodeModule: PartDef = {
  type: "photodiode-module",
  element: "iotsprout-photodiode-module",
  label: "Photodiode light sensor",
  keywords: "light lux brightness bpw34 photodiode lm393",
  group: "sensors",
  width: WIDTH,
  height: HEIGHT,
  pins,
  behaviors: [],
  defaults: { lux: 300, threshold: 1 },
  model: "photodiode-module",
  live: { ledPower: false, ledSignal: false },
  draw: () =>
    svg(
      WIDTH,
      HEIGHT,
      board(WIDTH, HEIGHT, PCB_BLUE) +
        hole(10, 10, 3.5) +
        hole(10, HEIGHT - 10, 3.5) +
        // The photodiode: a dark square die in a clear package, leads to the board.
        `<rect x="22" y="15" width="20" height="20" rx="2" fill="#d8dde3" fill-opacity="0.8" stroke="#8a8f96"/>` +
        `<rect x="27" y="20" width="10" height="10" fill="#2a2f36"/>` +
        // Trimmer and comparator.
        `<rect x="52" y="8" width="16" height="16" rx="2" fill="#2f6fd6"/><circle cx="60" cy="16" r="5" fill="#e9e5da"/><path d="M57,16 H63 M60,13 V19" stroke="#7a6a3a" stroke-width="1.5"/>` +
        chip(52, 30, 18, 12, "LM393") +
        led(82, 14, "#ff3b30", "ledPower") +
        text(82, 24, "PWR", 5) +
        led(82, 34, "#22c55e", "ledSignal") +
        text(82, 44, "DO", 5) +
        header(pins, "right"),
    ),
};
