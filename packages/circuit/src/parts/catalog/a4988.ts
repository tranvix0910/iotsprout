import type { PartDef } from "../types";
import { PCB_GREEN, board, chip, header, row, svg, text } from "./art";

const CARRIER = 60;
const WIDTH = 150;
const HEIGHT = 90;
const left = row(
  [
    ["EN", "digital"],
    ["MS1", "digital"],
    ["MS2", "digital"],
    ["MS3", "digital"],
    ["RST", "digital"],
    ["SLP", "digital"],
    ["STEP", "digital"],
    ["DIR", "digital"],
  ],
  { x: 0, y: 10 },
  "y",
);
const right = row(
  [
    ["VMOT", "power"],
    ["GND.1", "ground"],
    ["2B", "passive"],
    ["2A", "passive"],
    ["1A", "passive"],
    ["1B", "passive"],
    ["VDD", "power"],
    ["GND.2", "ground"],
  ],
  { x: CARRIER, y: 10 },
  "y",
);

/**
 * Pololu-style A4988 stepper driver carrier, drawn with the front of the 200-step motor it
 * turns: the shaft shows the rotor position. STEP/DIR/EN/MS1–MS3/RST/SLP go to the board; VMOT
 * and VDD must reach a supply. 1A/1B/2A/2B are the coil outputs.
 */
export const a4988: PartDef = {
  type: "a4988",
  element: "iotsprout-a4988",
  label: "Stepper driver (A4988)",
  keywords: "stepper motor driver step dir microstep pololu a4988",
  group: "motors",
  width: WIDTH,
  height: HEIGHT,
  pins: [...left, ...right],
  behaviors: [],
  defaults: { stepsPerRev: 200 },
  model: "a4988",
  live: { angle: 0, mode: "", driving: false },
  draw: () =>
    svg(
      WIDTH,
      HEIGHT,
      board(CARRIER, HEIGHT, PCB_GREEN) +
        chip(18, 30, 24, 24, "A4988") +
        `<rect x="20" y="62" width="20" height="14" rx="2" fill="#9aa5b1"/>` +
        text(CARRIER / 2, 86, "Iset", 4.5) +
        header(left, "left") +
        header(right, "right") +
        // NEMA 17 face with its shaft and a flat that shows the angle.
        `<rect x="${CARRIER + 12}" y="7" width="76" height="76" rx="8" fill="#3a3d42" stroke="#1f2124"/>` +
        `<circle cx="${CARRIER + 50}" cy="45" r="22" fill="#9aa0a8"/>` +
        `<g data-rotate="angle" data-cx="${CARRIER + 50}" data-cy="45">` +
        `<circle cx="${CARRIER + 50}" cy="45" r="7" fill="#d7dade"/>` +
        `<rect x="${CARRIER + 48}" y="21" width="4" height="18" rx="1" fill="#f97316"/></g>` +
        `<text x="${CARRIER + 50}" y="80" font-size="6" text-anchor="middle" fill="#e4e7eb" font-family="Arial, sans-serif" data-text="mode"></text>`,
    ),
};
