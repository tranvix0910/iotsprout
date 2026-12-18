import type { PartDef } from "../types";
import { FONT, PCB_BLUE, PCB_RED, board, chip, header, hole, led, row, svg, text } from "./art";

const TB_W = 100;
const TB_H = 100;
// SparkFun TB6612FNG breakout pinout: logic on the left, power and motors on the right.
const tbLeft = row(
  [
    ["PWMA", "digital"],
    ["AIN2", "digital"],
    ["AIN1", "digital"],
    ["STBY", "digital"],
    ["BIN1", "digital"],
    ["BIN2", "digital"],
    ["PWMB", "digital"],
    ["GND.1", "ground"],
  ],
  { x: 0, y: 10 },
  "y",
);
const tbRight = row(
  [
    ["VM", "power"],
    ["VCC", "power"],
    ["GND.2", "ground"],
    ["AO1", "passive"],
    ["AO2", "passive"],
    ["BO2", "passive"],
    ["BO1", "passive"],
    ["GND.3", "ground"],
  ],
  { x: TB_W, y: 10 },
  "y",
);

/**
 * Toshiba TB6612FNG dual motor driver on the common SparkFun-style breakout. AIN1/AIN2 pick
 * motor A's direction and PWMA its speed (AO1/AO2), the same for B; STBY must be HIGH to run.
 * VM is the motor supply (up to 13.5 V) and VCC the 2.7–5.5 V logic supply. The MOSFET bridge
 * wastes far less than an L298N, so it suits small battery robots.
 */
export const tb6612: PartDef = {
  type: "tb6612",
  element: "iotsprout-tb6612",
  label: "Motor driver (TB6612FNG)",
  keywords: "tb6612fng tb6612 dual h-bridge mosfet dc motor driver robot pwm standby",
  group: "motors",
  width: TB_W,
  height: TB_H,
  pins: [...tbLeft, ...tbRight],
  behaviors: [],
  model: "tb6612",
  outputs: ["AO1", "AO2", "BO1", "BO2"],
  live: { standby: true, speedA: "", speedB: "" },
  draw: () =>
    svg(
      TB_W,
      TB_H,
      board(TB_W, TB_H, PCB_RED) +
        chip(36, 30, 28, 34, "TB6612") +
        text(TB_W / 2, 76, "", 6, "#fff") +
        `<text x="${TB_W / 2}" y="20" font-size="6" text-anchor="middle" fill="#fff" ${FONT} data-text="speedA"></text>` +
        `<text x="${TB_W / 2}" y="82" font-size="6" text-anchor="middle" fill="#fff" ${FONT} data-text="speedB"></text>` +
        `<g data-show="standby"><text x="${TB_W / 2}" y="92" font-size="5" text-anchor="middle" fill="#fde68a" ${FONT}>STANDBY</text></g>` +
        header(tbLeft, "left") +
        header(tbRight, "right"),
    ),
};

const PCA_W = 200;
const PCA_H = 90;
const pcaLogic = row(
  [
    ["GND", "ground"],
    ["OE", "digital"],
    ["SCL", "digital"],
    ["SDA", "digital"],
    ["VCC", "power"],
    ["V+", "power"],
  ],
  { x: 0, y: 20 },
  "y",
);
const pcaOut = Array.from({ length: 16 }, (_, n) => ({
  name: `PWM${n}`,
  kind: "passive" as const,
  x: 30 + n * 10,
  y: 0,
}));

/**
 * NXP PCA9685 16-channel 12-bit PWM board (the Adafruit servo driver layout) on I2C at 0x40
 * (`address` adds A0–A5). Each PWM output can drive a servo's signal wire or a motor driver
 * input; V+ is the servo power rail. The Adafruit PWM Servo Driver library is not installed
 * (examples write the registers with Wire), but any sketch that speaks the datasheet works.
 */
export const pca9685: PartDef = {
  type: "pca9685",
  element: "iotsprout-pca9685",
  label: "16-channel PWM / servo driver (PCA9685)",
  keywords: "pca9685 16 channel pwm servo driver i2c 12-bit robot arm hexapod",
  group: "motors",
  width: PCA_W,
  height: PCA_H,
  pins: [...pcaLogic, ...pcaOut],
  behaviors: [],
  defaults: { address: 0 },
  model: "pca9685",
  outputs: pcaOut.map((p) => p.name),
  live: {
    frequency: "",
    ...Object.fromEntries(pcaOut.map((_, n) => [`led${n}`, false])),
  },
  draw: () =>
    svg(
      PCA_W,
      PCA_H,
      board(PCA_W, PCA_H, PCB_BLUE) +
        hole(8, PCA_H - 8, 3) +
        hole(PCA_W - 8, PCA_H - 8, 3) +
        chip(80, 40, 30, 30, "PCA9685") +
        `<text x="150" y="58" font-size="7" text-anchor="middle" fill="#fff" ${FONT} data-text="frequency"></text>` +
        pcaOut.map((p, n) => led(p.x, 26, "#22c55e", `led${n}`)).join("") +
        pcaOut.map((p, n) => (n % 4 === 0 ? text(p.x, 36, String(n), 5) : "")).join("") +
        header(pcaLogic, "left") +
        header(pcaOut, "top"),
    ),
};

const ESC_W = 130;
const ESC_H = 80;
const escPins = row(
  [
    ["SIG", "digital"],
    ["GND", "ground"],
    ["VBAT", "power"],
  ],
  { x: 0, y: 30 },
  "y",
);
const MOTOR = { x: 95, y: 40 };

/**
 * A hobby brushless ESC with its outrunner motor and propeller. SIG takes a servo-style pulse
 * of 1000–2000 µs (Servo.writeMicroseconds); the ESC arms after a second at minimum throttle,
 * calibrates if it starts at full throttle, and cuts the motor when the signal stops. VBAT is
 * the battery. `kv` (rpm per volt) and `volts` set the speed shown; the 3D world spins the
 * rotor with the motor's time constant.
 */
export const esc: PartDef = {
  type: "esc",
  element: "iotsprout-esc",
  label: "Brushless ESC + motor",
  keywords: "esc brushless bldc motor drone quadcopter propeller throttle arming kv",
  group: "motors",
  width: ESC_W,
  height: ESC_H,
  pins: escPins,
  behaviors: [],
  defaults: { kv: 2300, volts: 11.1 },
  model: "esc",
  live: { angle: 0, state: "no-signal", throttle: "", rpm: "" },
  draw: () =>
    svg(
      ESC_W,
      ESC_H,
      // The ESC in its shrink wrap.
      `<rect x="6" y="18" width="44" height="44" rx="5" fill="#1f2937" stroke="#0b1320"/>` +
        text(28, 34, "ESC", 7, "#e5e7eb") +
        `<text x="28" y="46" font-size="5.5" text-anchor="middle" fill="#a7f3d0" ${FONT} data-text="state"></text>` +
        `<text x="28" y="56" font-size="6" text-anchor="middle" fill="#fff" ${FONT} data-text="throttle"></text>` +
        ["#d1372b", "#facc15", "#2563eb"]
          .map(
            (c, i) =>
              `<line x1="50" y1="${32 + i * 8}" x2="${MOTOR.x - 22}" y2="${MOTOR.y - 8 + i * 8}" stroke="${c}" stroke-width="1.6"/>`,
          )
          .join("") +
        // Outrunner bell and a two-blade propeller that turns with the throttle.
        `<circle cx="${MOTOR.x}" cy="${MOTOR.y}" r="20" fill="#9ca3af" stroke="#4b5563"/>` +
        `<circle cx="${MOTOR.x}" cy="${MOTOR.y}" r="13" fill="#dc2626"/>` +
        `<g data-rotate="angle" data-cx="${MOTOR.x}" data-cy="${MOTOR.y}">` +
        `<rect x="${MOTOR.x - 3}" y="${MOTOR.y - 36}" width="6" height="72" rx="3" fill="#111827" fill-opacity="0.85"/></g>` +
        `<circle cx="${MOTOR.x}" cy="${MOTOR.y}" r="3" fill="#e5e7eb"/>` +
        `<text x="${MOTOR.x}" y="${ESC_H - 2}" font-size="6" text-anchor="middle" fill="#374151" ${FONT} data-text="rpm"></text>` +
        header(escPins, "left"),
    ),
};
