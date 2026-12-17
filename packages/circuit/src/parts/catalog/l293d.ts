import type { PartDef } from "../types";
import { chip, pin, svg } from "./art";

const WIDTH = 90;
const HEIGHT = 90;
/** DIP-16 pin names (TI datasheet pinout), pin 1 first. */
const NAMES: [string, "digital" | "passive" | "power" | "ground"][] = [
  ["EN1", "digital"],
  ["IN1", "digital"],
  ["OUT1", "passive"],
  ["GND.1", "ground"],
  ["GND.2", "ground"],
  ["OUT2", "passive"],
  ["IN2", "digital"],
  ["VCC2", "power"],
  ["EN2", "digital"],
  ["IN3", "digital"],
  ["OUT3", "passive"],
  ["GND.3", "ground"],
  ["GND.4", "ground"],
  ["OUT4", "passive"],
  ["IN4", "digital"],
  ["VCC1", "power"],
];
const CHIP_TOP = 60;
// Seen from above, notch on the left: pins 1–8 along the bottom, 9–16 back along the top.
const pins = NAMES.map(([name, kind], i) =>
  i < 8 ? pin(name, kind, (i + 1) * 10, HEIGHT) : pin(name, kind, (16 - i) * 10, CHIP_TOP),
);

const motor = (cx: number, n: number) =>
  `<circle cx="${cx}" cy="22" r="17" fill="#c9ccd1" stroke="#7d828a"/>` +
  `<g data-rotate="motor${n}Angle" data-cx="${cx}" data-cy="22"><circle cx="${cx}" cy="22" r="4" fill="#5b5f66"/><rect x="${cx - 1.5}" y="7" width="3" height="11" fill="#f97316"/></g>` +
  `<text x="${cx}" y="49" font-size="7" text-anchor="middle" fill="#e4e7eb" font-family="Arial, sans-serif" data-text="motor${n}Speed"></text>`;

/**
 * TI L293D quadruple half-H driver (DIP-16) with the two DC motors it drives drawn above it:
 * motor 1 between OUT1 and OUT2, motor 2 between OUT3 and OUT4. VCC1 is the 5 V logic supply
 * and VCC2 the motor supply; both must reach a supply for the motors to turn.
 */
export const l293d: PartDef = {
  type: "l293d",
  element: "iotsprout-l293d",
  label: "Motor driver (L293D)",
  keywords: "dc motor driver h-bridge l293d pwm speed direction",
  group: "motors",
  width: WIDTH,
  height: HEIGHT,
  pins,
  behaviors: [],
  defaults: { rpm: 120 },
  model: "l293d",
  outputs: ["OUT1", "OUT2", "OUT3", "OUT4"],
  live: { motor1Angle: 0, motor2Angle: 0, motor1Speed: "", motor2Speed: "" },
  draw: () =>
    svg(
      WIDTH,
      HEIGHT,
      `<rect x="0" y="0" width="${WIDTH}" height="52" rx="4" fill="#2a2d31"/>` +
        motor(25, 1) +
        motor(65, 2) +
        pins
          .map(
            (p) =>
              `<rect data-pin="${p.name}" x="${p.x - 2}" y="${p.y === HEIGHT ? HEIGHT - 6 : CHIP_TOP}" width="4" height="6" fill="#9aa5b1"><title>${p.name}</title></rect>`,
          )
          .join("") +
        chip(3, CHIP_TOP + 5, WIDTH - 6, 20, "L293D") +
        `<path d="M3,${CHIP_TOP + 11} A4,4 0 0 1 3,${CHIP_TOP + 19} Z" fill="#596170"/>` +
        "",
    ),
};
