import type { PartDef } from "../types";
import { PCB_BLUE, board, chip, header, row, screen, svg, text } from "./art";

// MAX7219 8x8 dot-matrix modules (a 32 mm 1088AS-style matrix over the driver), drawn at the
// canvas scale of 10 px per 2.54 mm header pitch: one matrix is about 116 px square.
const CELL = 14.5;
const PANEL = CELL * 8;

/** The matrix face: the LED canvas under a black mask with one round window per LED. */
function matrix(x: number, y: number, modules: number): string {
  const w = PANEL * modules;
  let holes = "";
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8 * modules; c++) {
      const cx = x + c * CELL + CELL / 2;
      const cy = y + r * CELL + CELL / 2;
      holes += `M${cx - 5} ${cy}a5 5 0 1 0 10 0a5 5 0 1 0 -10 0z`;
    }
  const seams = Array.from(
    { length: modules - 1 },
    (_, i) =>
      `<line x1="${x + (i + 1) * PANEL}" y1="${y}" x2="${x + (i + 1) * PANEL}" y2="${y + PANEL}" stroke="#3a3d42"/>`,
  ).join("");
  return (
    screen(x, y, w, PANEL, 8 * modules, 8) +
    `<path fill="#1b1c1f" fill-rule="evenodd" d="M${x} ${y}h${w}v${PANEL}h${-w}z${holes}"/>` +
    seams
  );
}

const inputs = (x: number) =>
  row(
    [
      ["VCC", "power"],
      ["GND", "ground"],
      ["DIN", "digital"],
      ["CS", "digital"],
      ["CLK", "digital"],
    ],
    { x, y: 40 },
    "y",
  );

const SINGLE_W = 150;
const SINGLE_H = 120;
const singlePins = inputs(0);

/**
 * One 8x8 red LED matrix on a MAX7219 module, input header on the left (VCC, GND, DIN, CS,
 * CLK). Digit register n drives row n from the top; bit 7 of a row is its leftmost LED.
 */
export const max7219Matrix: PartDef = {
  type: "max7219-matrix",
  element: "iotsprout-max7219-matrix",
  label: "8x8 LED matrix (MAX7219)",
  keywords: "dot matrix led display max7219 max7221 ledcontrol spi",
  group: "displays",
  width: SINGLE_W,
  height: SINGLE_H,
  pins: singlePins,
  behaviors: [],
  defaults: { modules: 1 },
  model: "max7219",
  draw: () =>
    svg(
      SINGLE_W,
      SINGLE_H,
      board(SINGLE_W, SINGLE_H, PCB_BLUE) +
        chip(6, 94, 18, 22, "7219") +
        matrix(30, 2, 1) +
        header(singlePins, "left"),
    ),
};

const QUAD_W = 500;
const QUAD_H = 120;
const quadPins = inputs(QUAD_W);

/**
 * Four MAX7219 matrices chained on one board (the FC-16 style "4-in-1"), input header on the
 * right. The chip nearest the header is device 0 for LedControl and is the rightmost matrix.
 */
export const max7219Matrix4: PartDef = {
  type: "max7219-matrix-4",
  element: "iotsprout-max7219-matrix-4",
  label: "8x32 LED matrix, 4-in-1 (MAX7219)",
  keywords: "dot matrix led display max7219 fc-16 4 in 1 32x8 chain ledcontrol md_max72xx spi",
  group: "displays",
  width: QUAD_W,
  height: QUAD_H,
  pins: quadPins,
  behaviors: [],
  defaults: { modules: 4 },
  model: "max7219",
  draw: () =>
    svg(
      QUAD_W,
      QUAD_H,
      board(QUAD_W, QUAD_H, PCB_BLUE) +
        matrix(4, 2, 4) +
        text(QUAD_W - 12, 112, "IN", 5) +
        header(quadPins, "right"),
    ),
};
