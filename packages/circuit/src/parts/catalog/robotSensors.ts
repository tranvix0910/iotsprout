import type { PartDef, PinDef } from "../types";
import {
  PCB_BLACK,
  PCB_BLUE,
  PCB_GREEN,
  board,
  chip,
  header,
  hole,
  led,
  row,
  svg,
  text,
} from "./art";

/*
 * Robot sensors (Phase 15): modules drawn from their datasheet outlines. In the 3D sandbox the
 * RobotSpec mounts them on the robot and the sensor bridge feeds them; on the plain canvas the
 * properties panel sets what they sense.
 */

/** The common I2C breakout header: VCC, GND, SCL, SDA along the top. */
const i2cPins = (x = 10, extra: [string, PinDef["kind"]][] = []) =>
  row([["VCC", "power"], ["GND", "ground"], ["SCL", "digital"], ["SDA", "digital"], ...extra], {
    x,
    y: 0,
  });

/** A small I2C breakout with one chip and a name, `w` wide. */
function i2cBoard(
  w: number,
  h: number,
  color: string,
  pins: PinDef[],
  body: string,
  name: string,
): () => string {
  return () =>
    svg(
      w,
      h,
      board(w, h, color) +
        hole(8, h - 8, 3) +
        hole(w - 8, h - 8, 3) +
        body +
        text(w / 2, h - 5, name, 6) +
        header(pins, "top"),
    );
}

const tofPins = i2cPins(10, [
  ["GPIO1", "digital"],
  ["XSHUT", "digital"],
]);
/** The VL53L0X/VL53L1X: a black package with the emitter and receiver windows. */
const tofBody =
  `<rect x="27" y="22" width="16" height="10" rx="1.5" fill="#15171a"/>` +
  `<circle cx="31.5" cy="27" r="2.2" fill="#3b3f46"/><circle cx="38.5" cy="27" r="2.2" fill="#5a2d82"/>`;

export const vl53l0x: PartDef = {
  type: "vl53l0x",
  element: "iotsprout-vl53l0x",
  label: "Laser distance sensor (VL53L0X)",
  keywords: "tof time of flight laser lidar distance range vl53l0x gy-530 i2c",
  group: "sensors",
  width: 70,
  height: 50,
  pins: tofPins,
  behaviors: [],
  defaults: { distance: 500 },
  model: "vl53l0x",
  draw: i2cBoard(70, 50, PCB_BLUE, tofPins, tofBody, "VL53L0X"),
};

export const vl53l1x: PartDef = {
  type: "vl53l1x",
  element: "iotsprout-vl53l1x",
  label: "Long-range laser distance sensor (VL53L1X)",
  keywords: "tof time of flight laser lidar distance range 4m vl53l1x i2c",
  group: "sensors",
  width: 70,
  height: 50,
  pins: tofPins,
  behaviors: [],
  defaults: { distance: 1000 },
  model: "vl53l1x",
  draw: i2cBoard(70, 50, PCB_BLACK, tofPins, tofBody, "VL53L1X"),
};

const compassPins = i2cPins(10, [["DRDY", "digital"]]);
/** Axis arrows printed on GY-271/273 boards: X forward (up the drawing), Y to the left. */
const axes =
  `<g stroke="#fff" stroke-width="1" fill="#fff">` +
  `<path d="M50,36 V22"/><path d="M48,24 L50,20 L52,24 Z"/>` +
  `<path d="M50,36 H36"/><path d="M38,34 L34,36 L38,38 Z"/></g>` +
  text(50, 18, "X", 5) +
  text(31, 38, "Y", 5);

export const qmc5883l: PartDef = {
  type: "qmc5883l",
  element: "iotsprout-qmc5883l",
  label: "Compass (QMC5883L, GY-271)",
  keywords: "compass magnetometer heading north magnetic qmc5883l gy-271 i2c",
  group: "sensors",
  width: 70,
  height: 50,
  pins: compassPins,
  behaviors: [],
  defaults: { heading: 0 },
  model: "qmc5883l",
  draw: i2cBoard(70, 50, PCB_BLUE, compassPins, chip(14, 22, 12, 12, "") + axes, "QMC5883L"),
};

export const hmc5883l: PartDef = {
  type: "hmc5883l",
  element: "iotsprout-hmc5883l",
  label: "Compass (HMC5883L, GY-273)",
  keywords: "compass magnetometer heading north magnetic hmc5883l gy-273 honeywell i2c",
  group: "sensors",
  width: 70,
  height: 50,
  pins: compassPins,
  behaviors: [],
  defaults: { heading: 0 },
  model: "hmc5883l",
  draw: i2cBoard(70, 50, PCB_BLUE, compassPins, chip(14, 22, 12, 12, "") + axes, "HMC5883L"),
};

const ms5837Pins = i2cPins(10);
export const ms5837: PartDef = {
  type: "ms5837",
  element: "iotsprout-ms5837",
  label: "Depth sensor (MS5837-30BA)",
  keywords: "depth pressure water underwater rov submarine bar30 ms5837 i2c",
  group: "sensors",
  width: 60,
  height: 50,
  pins: ms5837Pins,
  behaviors: [],
  defaults: { depth: 0, temperature: 20 },
  model: "ms5837",
  draw: i2cBoard(
    60,
    50,
    PCB_BLACK,
    ms5837Pins,
    // The gel-filled metal cap.
    `<circle cx="30" cy="26" r="8" fill="#c9ccd1" stroke="#8a8f96"/><circle cx="30" cy="26" r="5" fill="#e8e4d4"/>`,
    "MS5837",
  ),
};

const inaPins: PinDef[] = [
  ...i2cPins(10),
  ...row(
    [
      ["VIN+", "passive"],
      ["VIN-", "passive"],
    ],
    { x: 80, y: 20 },
    "y",
  ),
];
export const ina219: PartDef = {
  type: "ina219",
  element: "iotsprout-ina219",
  label: "Current and power sensor (INA219)",
  keywords: "current voltage power battery monitor shunt ina219 i2c",
  group: "sensors",
  width: 80,
  height: 50,
  pins: inaPins,
  behaviors: [],
  defaults: { busVoltage: 5, current: 0.1 },
  model: "ina219",
  draw: () =>
    svg(
      80,
      50,
      board(80, 50, PCB_BLUE) +
        hole(8, 42, 3) +
        chip(14, 22, 14, 10, "INA219") +
        // The 0.1 Ω shunt resistor (R100).
        `<rect x="36" y="22" width="16" height="8" rx="1" fill="#2a2a2a"/>` +
        text(44, 28.5, "R100", 4.5) +
        text(38, 45, "INA219", 6) +
        header(inaPins.slice(0, 4), "top") +
        header(inaPins.slice(4), "right"),
    ),
};

const tcsPins = i2cPins(10, [
  ["INT", "digital"],
  ["LED", "digital"],
]);
export const tcs34725: PartDef = {
  type: "tcs34725",
  element: "iotsprout-tcs34725",
  label: "Colour sensor (TCS34725)",
  keywords: "color colour rgb light sensor tcs34725 i2c",
  group: "sensors",
  width: 70,
  height: 60,
  pins: tcsPins,
  behaviors: [],
  defaults: { r: 220, g: 30, b: 30, brightness: 1 },
  model: "tcs34725",
  live: { swatch: "rgb(220, 30, 30)" },
  draw: () =>
    svg(
      70,
      60,
      board(70, 60, PCB_BLUE) +
        hole(8, 52, 3) +
        hole(62, 52, 3) +
        // The surface the sensor sees, as a swatch (fill follows the live colour).
        `<rect x="44" y="22" width="16" height="16" rx="2" data-fill="swatch" fill="rgb(220, 30, 30)" stroke="#0b1320"/>` +
        chip(14, 24, 10, 10, "") +
        // The white LED beside it.
        `<circle cx="32" cy="29" r="4" fill="#f5f5f0" stroke="#b9b9b0"/>` +
        text(35, 50, "TCS34725", 6) +
        header(tcsPins, "top"),
    ),
};

const obstaclePins = row(
  [
    ["VCC", "power"],
    ["GND", "ground"],
    ["OUT", "digital"],
  ],
  { x: 0, y: 10 },
  "y",
);
export const irObstacle: PartDef = {
  type: "ir-obstacle",
  element: "iotsprout-ir-obstacle",
  label: "IR obstacle sensor (FC-51)",
  keywords: "infrared ir obstacle avoidance proximity fc-51 robot",
  group: "sensors",
  width: 100,
  height: 40,
  pins: obstaclePins,
  behaviors: [],
  defaults: { distance: 100, range: 10 },
  model: "ir-obstacle",
  live: { ledPower: true, ledSignal: false },
  draw: () =>
    svg(
      100,
      40,
      board(100, 40, PCB_BLUE) +
        // Trimmer, LM393, LEDs, then the IR LED (clear) and photodiode (dark) at the front.
        `<rect x="22" y="12" width="14" height="14" rx="2" fill="#2f6fd6"/><circle cx="29" cy="19" r="4.5" fill="#e9e5da"/>` +
        chip(40, 13, 16, 12, "LM393") +
        led(62, 14, "#ff3b30", "ledPower") +
        led(62, 26, "#22c55e", "ledSignal") +
        `<rect x="74" y="8" width="18" height="9" rx="4" fill="#dfe6ee" stroke="#8a8f96"/>` +
        `<rect x="74" y="23" width="18" height="9" rx="4" fill="#1b1d21"/>` +
        header(obstaclePins, "left"),
    ),
};

const qtrPins: PinDef[] = [
  ...row(
    [
      ["LEDON", "digital"],
      ["GND", "ground"],
      ["VCC", "power"],
    ],
    { x: 10, y: 0 },
  ),
  ...row(
    Array.from({ length: 8 }, (_, i) => [String(i + 1), "digital"] as [string, PinDef["kind"]]),
    { x: 40, y: 0 },
  ),
];
const qtrLive: Record<string, boolean> = {};
for (let i = 0; i < 8; i++) qtrLive[`dark${i}`] = false;
export const qtr8: PartDef = {
  type: "qtr-8",
  element: "iotsprout-qtr-8",
  label: "Line sensor array (QTR-8RC / QTR-8A)",
  keywords: "line follower reflectance array qtr qtr-8rc qtr-8a pololu robot ir",
  group: "sensors",
  width: 130,
  height: 40,
  pins: qtrPins,
  behaviors: [],
  // kind: "rc" (timed digital) or "analog". line: which sensors see black, sensor 1 first.
  defaults: { kind: "rc", line: "00011000" },
  model: "qtr-8",
  live: qtrLive,
  draw: () =>
    svg(
      130,
      40,
      board(130, 40, PCB_BLACK) +
        Array.from(
          { length: 8 },
          (_, i) =>
            // Each pair: an emitter and a phototransistor, lit red while it sees a line.
            `<rect x="${18 + i * 13}" y="20" width="9" height="12" rx="1.5" fill="#2b2b2b" stroke="#555"/>` +
            `<g data-show="dark${i}" style="display:none"><rect x="${18 + i * 13}" y="20" width="9" height="12" rx="1.5" fill="#ff3b30" fill-opacity="0.75"/></g>`,
        ).join("") +
        header(qtrPins, "top"),
    ),
};

const encoderPins = row(
  [
    ["VCC", "power"],
    ["GND", "ground"],
    ["A", "digital"],
    ["B", "digital"],
  ],
  { x: 0, y: 10 },
  "y",
);
export const wheelEncoder: PartDef = {
  type: "wheel-encoder",
  element: "iotsprout-wheel-encoder",
  label: "Wheel encoder (optical, 20 slots)",
  keywords: "encoder wheel speed odometry rpm lm393 slotted optical hall quadrature robot",
  group: "sensors",
  width: 100,
  height: 50,
  pins: encoderPins,
  behaviors: [],
  defaults: { ppr: 20 },
  model: "wheel-encoder",
  live: { wheelAngle: 0 },
  draw: () =>
    svg(
      100,
      50,
      board(100, 50, PCB_BLUE) +
        chip(16, 18, 16, 12, "LM393") +
        // The slotted disc turning in the fork.
        `<g data-rotate="wheelAngle" data-cx="70" data-cy="25">` +
        `<circle cx="70" cy="25" r="19" fill="#1d1f22"/>` +
        Array.from({ length: 20 }, (_, i) => {
          const a = (i * 2 * Math.PI) / 20;
          return `<rect x="${(70 + 14 * Math.cos(a) - 1.2).toFixed(2)}" y="${(25 + 14 * Math.sin(a) - 2.5).toFixed(2)}" width="2.4" height="5" fill="#e9e5da" transform="rotate(${((a * 180) / Math.PI + 90).toFixed(1)} ${(70 + 14 * Math.cos(a)).toFixed(2)} ${(25 + 14 * Math.sin(a)).toFixed(2)})"/>`;
        }).join("") +
        `<circle cx="70" cy="25" r="4" fill="#8a8f96"/></g>` +
        `<rect x="40" y="6" width="10" height="38" rx="2" fill="#24272b"/>` +
        header(encoderPins, "left"),
    ),
};

const limitPins = row(
  [
    ["VCC", "power"],
    ["GND", "ground"],
    ["SIG", "digital"],
  ],
  { x: 0, y: 10 },
  "y",
);
export const limitSwitch: PartDef = {
  type: "limit-switch",
  element: "iotsprout-limit-switch",
  label: "Limit switch / bumper",
  keywords: "limit switch bumper microswitch endstop collision contact robot",
  group: "input",
  width: 90,
  height: 40,
  pins: limitPins,
  behaviors: [],
  defaults: { pressed: false },
  model: "limit-switch",
  live: { ledSignal: false, lever: 0 },
  draw: () =>
    svg(
      90,
      40,
      board(90, 40, PCB_GREEN) +
        led(24, 20, "#ff3b30", "ledSignal") +
        // KW12-3 microswitch body and its lever (it swings in while pressed).
        `<rect x="38" y="10" width="34" height="20" rx="2" fill="#1b1d21"/>` +
        `<rect x="44" y="26" width="4" height="4" fill="#c9ccd1"/>` +
        `<g data-rotate="lever" data-cx="42" data-cy="10"><path d="M42,10 L84,4" stroke="#c9ccd1" stroke-width="2.5" stroke-linecap="round"/><circle cx="84" cy="4" r="3" fill="#c9ccd1"/></g>` +
        header(limitPins, "left"),
    ),
};

const touchPins = row(
  [
    ["X+", "analog"],
    ["Y+", "analog"],
    ["X-", "digital"],
    ["Y-", "digital"],
  ],
  { x: 0, y: 20 },
  "y",
);
/** A 4-wire resistive touch panel; the ball-on-plate table (R12) reads the ball with one. */
export const touchPanel: PartDef = {
  type: "touch-panel",
  element: "iotsprout-touch-panel",
  label: "Resistive touch panel (4-wire)",
  keywords: "touch panel resistive 4-wire touchscreen position ball plate x y",
  group: "sensors",
  width: 140,
  height: 110,
  pins: touchPins,
  behaviors: [],
  defaults: { x: 0.5, y: 0.5, touched: false },
  model: "touch-panel",
  live: { touched: false },
  draw: () =>
    svg(
      140,
      110,
      // The glass with its silver bus bars, and the flat cable to the header.
      `<rect x="20" y="4" width="116" height="102" rx="3" fill="#cfd8dc" stroke="#90a4ae"/>` +
        `<rect x="26" y="10" width="104" height="90" fill="#eceff1"/>` +
        `<path d="M26,10 V100 M130,10 V100" stroke="#9e9e9e" stroke-width="2"/>` +
        `<g data-show="touched" style="display:none"><circle cx="78" cy="55" r="7" fill="#d0d0d0" stroke="#616161"/></g>` +
        `<rect x="6" y="14" width="16" height="44" fill="#d4a017" fill-opacity="0.7"/>` +
        text(78, 104, "4-wire touch", 6, "#455a64") +
        header(touchPins, "left"),
    ),
};

const rcPins = row(
  [
    ["GND", "ground"],
    ["VCC", "power"],
    ["PPM", "digital"],
    ["SBUS", "digital"],
  ],
  { x: 0, y: 10 },
  "y",
);
const rcDefaults: Record<string, number | boolean> = { inverted: true };
[1500, 1500, 1000, 1500, 1000, 1000, 1000, 1000].forEach((v, i) => (rcDefaults[`ch${i + 1}`] = v));
export const rcReceiver: PartDef = {
  type: "rc-receiver",
  element: "iotsprout-rc-receiver",
  label: "RC receiver (PPM / SBUS)",
  keywords: "rc radio receiver transmitter ppm sbus frsky flysky drone remote control",
  group: "communication",
  width: 90,
  height: 50,
  pins: rcPins,
  behaviors: [],
  defaults: rcDefaults,
  model: "rc-receiver",
  live: { linkLed: true },
  draw: () =>
    svg(
      90,
      50,
      `<rect x="0.5" y="0.5" width="89" height="49" rx="5" fill="#2b2f36" stroke="#0b1320"/>` +
        text(50, 22, "RX", 10) +
        text(50, 34, "PPM · SBUS", 5.5) +
        led(80, 10, "#22c55e", "linkLed") +
        // The two antenna leads.
        `<path d="M86,30 C96,32 96,44 104,46" stroke="#111" stroke-width="1.5" fill="none"/>` +
        header(rcPins, "left"),
    ),
};

const windPins = row(
  [
    ["GND", "ground"],
    ["VANE", "analog"],
    ["SPEED", "digital"],
  ],
  { x: 0, y: 30 },
  "y",
);
export const windSensor: PartDef = {
  type: "wind-sensor",
  element: "iotsprout-wind-sensor",
  label: "Wind vane and anemometer",
  keywords: "wind speed direction vane anemometer weather sailing boat",
  group: "sensors",
  width: 120,
  height: 90,
  pins: windPins,
  behaviors: [],
  defaults: { speed: 10, direction: 0 },
  model: "wind-sensor",
  live: { vaneAngle: 0 },
  draw: () =>
    svg(
      120,
      90,
      board(120, 90, "#3a4048") +
        // Anemometer cups on the left, vane on the right (its arrow points into the wind).
        `<circle cx="40" cy="40" r="4" fill="#c9ccd1"/>` +
        [0, 120, 240]
          .map((d) => {
            const a = (d * Math.PI) / 180;
            const x = 40 + 18 * Math.cos(a);
            const y = 40 + 18 * Math.sin(a);
            return `<path d="M40,40 L${x.toFixed(1)},${y.toFixed(1)}" stroke="#c9ccd1" stroke-width="2"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="#e9e5da"/>`;
          })
          .join("") +
        `<g data-rotate="vaneAngle" data-cx="88" data-cy="40"><path d="M88,58 L88,22" stroke="#e9e5da" stroke-width="2"/><path d="M83,28 L88,18 L93,28 Z" fill="#e9e5da"/><path d="M82,58 L88,50 L94,58 Z" fill="#e9e5da"/></g>` +
        `<circle cx="88" cy="40" r="3" fill="#8a8f96"/>` +
        text(64, 84, "WIND", 6) +
        header(windPins, "left"),
    ),
};

const lidarPins = row(
  [
    ["GND", "ground"],
    ["RX", "digital"],
    ["TX", "digital"],
    ["VCC", "power"],
    ["MOTOCTL", "digital"],
  ],
  { x: 20, y: 120 },
);
export const rplidarA1: PartDef = {
  type: "rplidar-a1",
  element: "iotsprout-rplidar-a1",
  label: "360° lidar (RPLIDAR A1)",
  keywords: "lidar laser scanner 360 rplidar slamtec mapping slam uart robot",
  group: "sensors",
  width: 100,
  height: 120,
  pins: lidarPins,
  behaviors: [],
  model: "rplidar-a1",
  draw: () =>
    svg(
      100,
      120,
      // Base plate, the round scanning head and its window.
      `<rect x="6" y="20" width="88" height="94" rx="10" fill="#202327" stroke="#0b1320"/>` +
        `<circle cx="50" cy="58" r="34" fill="#2e3238" stroke="#4a4f57"/>` +
        `<circle cx="50" cy="58" r="22" fill="#15171a"/>` +
        `<rect x="44" y="34" width="12" height="8" rx="2" fill="#b02a2a" fill-opacity="0.85"/>` +
        text(50, 106, "RPLIDAR A1", 6) +
        `<rect x="14" y="110" width="70" height="10" fill="#24272b"/>` +
        header(lidarPins, "bottom"),
    ),
};

const emgPins = row(
  [
    ["VCC", "power"],
    ["GND", "ground"],
    ["SIG", "analog"],
  ],
  { x: 0, y: 14 },
  "y",
);
/** A MyoWare-style EMG muscle sensor: three snap electrodes and the envelope output on SIG. */
export const emgSensor: PartDef = {
  type: "emg-sensor",
  element: "iotsprout-emg-sensor",
  label: "EMG muscle sensor (MyoWare-style)",
  keywords: "emg muscle myoware electromyography envelope prosthetic exoskeleton analog",
  group: "sensors",
  width: 110,
  height: 56,
  pins: emgPins,
  behaviors: [],
  defaults: { activation: 0, gain: 3.2 },
  model: "emg-sensor",
  live: { level: 0 },
  draw: () =>
    svg(
      110,
      56,
      board(110, 56, "#c0392b") +
        // The three electrode snaps: two on the muscle, the reference off it.
        `<circle cx="40" cy="28" r="9" fill="#d6d6d6" stroke="#7f8c8d"/>` +
        `<circle cx="70" cy="28" r="9" fill="#d6d6d6" stroke="#7f8c8d"/>` +
        `<circle cx="96" cy="14" r="6" fill="#d6d6d6" stroke="#7f8c8d"/>` +
        // The envelope LED glows with the muscle's activation.
        `<circle cx="96" cy="40" r="4" fill="#f1c40f" data-opacity="level" style="opacity:0"/>` +
        text(60, 52, "EMG", 6) +
        header(emgPins, "left"),
    ),
};

const fsrPins = row(
  [
    ["VCC", "power"],
    ["OUT", "analog"],
    ["GND", "ground"],
  ],
  { x: 0, y: 12 },
  "y",
);
/** An FSR 402 with its 10 kΩ divider resistor on a small board: OUT rises with the force. */
export const fsr: PartDef = {
  type: "fsr",
  element: "iotsprout-fsr",
  label: "Force sensor (FSR 402 + 10 kΩ)",
  keywords: "fsr force sensitive resistor pressure touch grip squeeze 402 analog",
  group: "sensors",
  width: 100,
  height: 44,
  pins: fsrPins,
  behaviors: [],
  defaults: { force: 0 },
  model: "fsr",
  live: { pressed: false },
  draw: () =>
    svg(
      100,
      44,
      board(46, 44, PCB_BLUE) +
        `<rect x="46" y="19" width="22" height="6" fill="#c9a227"/>` +
        `<circle cx="80" cy="22" r="17" fill="#2b2b2b" stroke="#c9a227" stroke-width="2"/>` +
        `<g data-show="pressed" style="display:none"><circle cx="80" cy="22" r="9" fill="#e67e22" opacity="0.7"/></g>` +
        text(24, 40, "FSR", 6) +
        header(fsrPins, "left"),
    ),
};

export const ROBOT_SENSORS = [
  emgSensor,
  fsr,
  vl53l0x,
  vl53l1x,
  qmc5883l,
  hmc5883l,
  ms5837,
  ina219,
  tcs34725,
  irObstacle,
  qtr8,
  wheelEncoder,
  limitSwitch,
  touchPanel,
  rcReceiver,
  windSensor,
  rplidarA1,
];
