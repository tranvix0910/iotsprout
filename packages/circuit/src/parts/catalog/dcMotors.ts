import type { PartDef } from "../types";
import { FONT, PCB_RED, board, chip, header, hole, led, pin, row, svg, text } from "./art";

const MOTOR_W = 80;
const MOTOR_H = 100;
const motorPins = [pin("+", "passive", 30, MOTOR_H), pin("-", "passive", 50, MOTOR_H)];

/**
 * A brushed DC gear motor (the yellow "TT" kind) seen from its shaft end. Its speed follows the
 * voltage across + and −: `rpm` at 5 V, the other way round when reversed, still when both
 * ends are at the same level or one floats. Wire it to a board pin, a supply, or the outputs of
 * an L293D or L298N driver.
 */
export const dcMotor: PartDef = {
  type: "dc-motor",
  element: "iotsprout-dc-motor",
  label: "DC motor",
  keywords: "dc motor gear tt brushed wheel spin rpm h-bridge",
  group: "motors",
  width: MOTOR_W,
  height: MOTOR_H,
  pins: motorPins,
  behaviors: [],
  defaults: { rpm: 200 },
  model: "dc-motor",
  live: { angle: 0, speed: "" },
  draw: () =>
    svg(
      MOTOR_W,
      MOTOR_H,
      `<rect x="8" y="4" width="64" height="70" rx="6" fill="#f2c230" stroke="#a9821a"/>` +
        `<circle cx="40" cy="36" r="24" fill="#e0b021" stroke="#a9821a"/>` +
        `<g data-rotate="angle" data-cx="40" data-cy="36">` +
        `<rect x="37" y="14" width="6" height="44" rx="1" fill="#f7f7f5" stroke="#9aa0a6"/>` +
        `<circle cx="40" cy="36" r="7" fill="#f7f7f5" stroke="#9aa0a6"/>` +
        `<rect x="38.5" y="16" width="3" height="5" fill="#d1372b"/></g>` +
        `<text x="40" y="69" font-size="7" text-anchor="middle" fill="#3a2f12" ${FONT} data-text="speed"></text>` +
        // Leads from the motor's tabs down to the two pins.
        `<line x1="30" y1="74" x2="30" y2="${MOTOR_H - 6}" stroke="#d1372b" stroke-width="2"/>` +
        `<line x1="50" y1="74" x2="50" y2="${MOTOR_H - 6}" stroke="#222" stroke-width="2"/>` +
        motorPins
          .map(
            (p) =>
              `<rect data-pin="${p.name}" x="${p.x - 3}" y="${MOTOR_H - 6}" width="6" height="6" fill="#9aa5b1"><title>${p.name}</title></rect>`,
          )
          .join("") +
        text(22, 82, "+", 8, "#ffffff") +
        text(58, 82, "−", 8, "#ffffff"),
    ),
};

const L298_W = 130;
const L298_H = 140;
const l298Outputs = [
  pin("OUT1", "passive", 0, 50),
  pin("OUT2", "passive", 0, 70),
  pin("OUT3", "passive", L298_W, 70),
  pin("OUT4", "passive", L298_W, 50),
];
const l298Power = row(
  [
    ["12V", "power"],
    ["GND", "ground"],
    ["5V", "power"],
  ],
  { x: 20, y: L298_H },
);
const l298Logic = row(
  [
    ["ENA", "digital"],
    ["IN1", "digital"],
    ["IN2", "digital"],
    ["IN3", "digital"],
    ["IN4", "digital"],
    ["ENB", "digital"],
  ],
  { x: 60, y: L298_H },
);

const terminal = (x: number, y: number, w: number, h: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="#2a7de1" stroke="#18356b"/>`;
/** A 2-pin jumper cap over the ENA or ENB header pair, shown while `key` is truthy. */
const jumper = (x: number, key: string) =>
  `<g data-show="${key}"><rect x="${x - 2}" y="${L298_H - 22}" width="14" height="8" rx="1" fill="#1c1e21"/></g>`;

/**
 * An L298N dual full-bridge driver module (ST L298N, Multiwatt15, on the common red board).
 * IN1/IN2 drive OUT1/OUT2 (motor A) while ENA is HIGH, IN3/IN4 drive OUT3/OUT4 (motor B)
 * while ENB is HIGH: one input HIGH and the other LOW turns the motor, equal inputs brake it,
 * enable LOW lets it coast (L298 datasheet, figure 6). With the ENA/ENB jumpers on (the props
 * `enaJumper`/`enbJumper`) the enables are tied to the board's +5 V; take a jumper off to drive
 * that enable from a PWM pin. 12V is the motor supply and must reach a supply for anything to
 * turn; with it the power LED lights.
 */
export const l298n: PartDef = {
  type: "l298n",
  element: "iotsprout-l298n",
  label: "Motor driver (L298N)",
  keywords: "l298n l298 dual h-bridge dc motor driver module pwm ena enb speed direction",
  group: "motors",
  width: L298_W,
  height: L298_H,
  pins: [...l298Outputs, ...l298Power, ...l298Logic],
  behaviors: [],
  defaults: { enaJumper: true, enbJumper: true },
  model: "l298n",
  outputs: ["OUT1", "OUT2", "OUT3", "OUT4"],
  live: { power: false, enaJumper: true, enbJumper: true },
  draw: () =>
    svg(
      L298_W,
      L298_H,
      board(L298_W, L298_H, PCB_RED) +
        hole(8, 8, 3) +
        hole(L298_W - 8, 8, 3) +
        hole(8, L298_H - 34, 3) +
        hole(L298_W - 8, L298_H - 34, 3) +
        // Heatsink with fins, and the L298N under it.
        `<rect x="34" y="4" width="62" height="38" rx="2" fill="#2b2f35"/>` +
        Array.from(
          { length: 7 },
          (_, i) => `<rect x="${37 + i * 8.5}" y="6" width="4" height="34" fill="#4a5059"/>`,
        ).join("") +
        chip(42, 46, 46, 14, "L298N") +
        // Screw terminals: motor A on the left, motor B on the right, power at the front.
        terminal(4, 40, 16, 40) +
        terminal(L298_W - 20, 40, 16, 40) +
        terminal(14, L298_H - 30, 34, 16) +
        text(14, 36, "MOTOR A", 5, "#fff", "start") +
        text(L298_W - 14, 36, "MOTOR B", 5, "#fff", "end") +
        `<rect x="54" y="${L298_H - 30}" width="66" height="18" rx="1" fill="#1c1e21"/>` +
        jumper(60, "enaJumper") +
        jumper(110, "enbJumper") +
        text(65, L298_H - 34, "ENA", 4.5, "#fff") +
        text(115, L298_H - 34, "ENB", 4.5, "#fff") +
        // The 78M05 regulator and the power LED.
        chip(60, 66, 18, 12, "78M05") +
        led(100, 72, "#ff3b30", "power") +
        text(100, 84, "PWR", 4.5, "#fff") +
        header(l298Outputs.slice(0, 2), "left") +
        header(l298Outputs.slice(2), "right") +
        header([...l298Power, ...l298Logic], "bottom"),
    ),
};

const ULN_W = 190;
const ULN_H = 110;
const ulnInputs = row(
  [
    ["IN1", "digital"],
    ["IN2", "digital"],
    ["IN3", "digital"],
    ["IN4", "digital"],
  ],
  { x: 0, y: 30 },
  "y",
);
const ulnPower = row(
  [
    ["VCC", "power"],
    ["GND", "ground"],
  ],
  { x: 40, y: ULN_H },
);
// Gear shaft of the 28BYJ-48: offset from the motor's centre, with two flats.
const SHAFT = { x: 140, y: 42 };

/**
 * A 28BYJ-48 5 V unipolar geared stepper on its ULN2003 driver board. IN1–IN4 switch the
 * blue, pink, yellow and orange coils to ground through the ULN2003 Darlingtons; LEDs A–D show
 * which coils are on. Half steps give 4096 steps per output shaft turn and full steps 2048
 * (64 per rotor turn, 1:64 gearbox). VCC (5–12 V on the board, 5 V for this motor) must reach
 * a supply. The drawing shows the motor beside the board, with its shaft angle.
 */
export const uln2003Stepper: PartDef = {
  type: "uln2003-stepper",
  element: "iotsprout-uln2003-stepper",
  label: "Stepper 28BYJ-48 + ULN2003",
  keywords: "28byj-48 28byj48 uln2003 unipolar geared stepper motor driver 5v 2048 4096",
  group: "motors",
  width: ULN_W,
  height: ULN_H,
  pins: [...ulnInputs, ...ulnPower],
  behaviors: [],
  model: "uln2003-stepper",
  live: { angle: 0, ledA: false, ledB: false, ledC: false, ledD: false },
  draw: () =>
    svg(
      ULN_W,
      ULN_H,
      // ULN2003 board.
      `<rect x="0.5" y="10.5" width="89" height="${ULN_H - 11}" rx="3" fill="#1f6b3a" stroke="#0b1320" stroke-opacity="0.4"/>` +
        chip(30, 22, 22, 46, "ULN2003") +
        ["A", "B", "C", "D"]
          .map((n, i) => led(70, 26 + i * 12, "#ff3b30", `led${n}`) + text(80, 28 + i * 12, n, 5))
          .join("") +
        `<rect x="58" y="78" width="28" height="10" rx="1" fill="#f7f7f5"/>` +
        text(72, 86, "5-12V", 5, "#1c1e21") +
        header(ulnInputs, "left") +
        header(ulnPower, "bottom") +
        // The motor: steel can, blue cap, red/blue/pink/yellow/orange leads into the board.
        ["#d1372b", "#2563eb", "#ec4899", "#eab308", "#f97316"]
          .map(
            (c, i) =>
              `<line x1="86" y1="${48 + i * 3}" x2="104" y2="${48 + i * 3}" stroke="${c}" stroke-width="1.6"/>`,
          )
          .join("") +
        `<rect x="${SHAFT.x - 40}" y="52" width="80" height="16" rx="2" fill="#b9bec5" stroke="#7d828a"/>` +
        `<circle cx="${SHAFT.x}" cy="60" r="36" fill="#c9ccd1" stroke="#7d828a"/>` +
        `<circle cx="${SHAFT.x}" cy="60" r="28" fill="#2f5fb3"/>` +
        `<circle cx="${SHAFT.x}" cy="${SHAFT.y}" r="9" fill="#d8dbdf" stroke="#7d828a"/>` +
        `<g data-rotate="angle" data-cx="${SHAFT.x}" data-cy="${SHAFT.y}">` +
        `<rect x="${SHAFT.x - 2.5}" y="${SHAFT.y - 6}" width="5" height="12" rx="1" fill="#f2f3f4" stroke="#6b7078"/>` +
        `<rect x="${SHAFT.x - 1}" y="${SHAFT.y - 15}" width="2" height="8" fill="#f97316"/></g>` +
        text(SHAFT.x, 84, "28BYJ-48", 6) +
        text(SHAFT.x, 92, "5VDC", 5),
    ),
};
