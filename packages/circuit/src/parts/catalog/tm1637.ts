import type { PartDef } from "../types";
import { PCB_BLUE, board, chip, header, hole, row, svg } from "./art";

const WIDTH = 170;
const HEIGHT = 80;
const pins = row(
  [
    ["CLK", "digital"],
    ["DIO", "digital"],
    ["VCC", "power"],
    ["GND", "ground"],
  ],
  { x: WIDTH, y: 20 },
  "y",
);

// Segments a–g of one 0.36" digit as [x, y, w, h] from the digit's top-left corner.
const SEGMENTS: [number, number, number, number][] = [
  [4, 0, 16, 4], // a
  [20, 4, 4, 16], // b
  [20, 24, 4, 16], // c
  [4, 40, 16, 4], // d
  [0, 24, 4, 16], // e
  [0, 4, 4, 16], // f
  [4, 20, 16, 4], // g
];
const DIGIT_X = [14, 44, 82, 112];
const DIGIT_Y = 17;

/** Live keys: `s<digit><segment>` for each segment, the colon, and the LEDs' brightness. */
const live: Record<string, boolean | number> = { colon: false, glow: 1 };
for (let d = 0; d < 4; d++) for (let s = 0; s < 7; s++) live[`s${d}${s}`] = false;

/** Segment rectangles of digit `d`; lit ones follow the live `s<digit><segment>` values. */
const digit = (d: number, fill: string, lit: boolean) =>
  SEGMENTS.map(([x, y, w, h], s) => {
    const show = lit ? ` data-show="s${d}${s}" style="display:none"` : "";
    return `<rect x="${DIGIT_X[d]! + x}" y="${DIGIT_Y + y}" width="${w}" height="${h}" rx="1.5" fill="${fill}"${show}/>`;
  }).join("");

const colonDots = (fill: string) =>
  `<circle cx="76" cy="${DIGIT_Y + 13}" r="2.5" fill="${fill}"/><circle cx="76" cy="${DIGIT_Y + 31}" r="2.5" fill="${fill}"/>`;

/**
 * The common TM1637 4-digit clock module (0.36" common-anode digits with a centre colon),
 * header CLK, DIO, VCC, GND on the right. The colon is grid 2's DP line, as on these boards.
 */
export const tm1637: PartDef = {
  type: "tm1637",
  element: "iotsprout-tm1637",
  label: "4-digit 7-segment display (TM1637)",
  keywords: "tm1637 clock 7 segment seven digit display tm1637display 2-wire",
  group: "displays",
  width: WIDTH,
  height: HEIGHT,
  pins,
  behaviors: [],
  model: "tm1637",
  live,
  draw: () =>
    svg(
      WIDTH,
      HEIGHT,
      board(WIDTH, HEIGHT, PCB_BLUE) +
        hole(6, 6, 2.5) +
        hole(6, HEIGHT - 6, 2.5) +
        `<rect x="8" y="10" width="136" height="58" rx="2" fill="#16171a"/>` +
        [0, 1, 2, 3].map((d) => digit(d, "#3b1414", false)).join("") +
        colonDots("#3b1414") +
        // Lit segments, dimmed with the brightness the sketch set.
        `<g data-opacity="glow">` +
        [0, 1, 2, 3].map((d) => digit(d, "#ff3326", true)).join("") +
        `<g data-show="colon" style="display:none">${colonDots("#ff3326")}</g>` +
        `</g>` +
        chip(14, 70, 30, 8, "TM1637") +
        header(pins, "right"),
    ),
};
