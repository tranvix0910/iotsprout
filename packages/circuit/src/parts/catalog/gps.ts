import type { PartDef } from "../types";
import { PCB_BLUE, board, chip, header, hole, led, row, svg, text } from "./art";

const WIDTH = 110;
const HEIGHT = 110;
const pins = row(
  [
    ["VCC", "power"],
    ["RX", "digital"],
    ["TX", "digital"],
    ["GND", "ground"],
  ],
  { x: 40, y: HEIGHT },
);

/**
 * GY-NEO6MV2 GPS module (u-blox NEO-6M): NMEA sentences from TX at 9600 baud once a second,
 * for the position, altitude and speed set in its props. Wire TX to the board's RX (pin 0) or
 * to any pin read with SoftwareSerial.
 */
export const gpsNeo6m: PartDef = {
  type: "gps-neo6m",
  element: "iotsprout-gps-neo6m",
  label: "GPS module (NEO-6M)",
  keywords: "gps gnss location position latitude longitude nmea ublox serial",
  group: "communication",
  width: WIDTH,
  height: HEIGHT,
  pins,
  behaviors: [],
  defaults: {
    latitude: 48.85837,
    longitude: 2.294481,
    altitude: 35,
    speed: 0,
    course: 0,
    satellites: 8,
    fix: true,
    time: "now",
    baud: 9600,
  },
  model: "gps-neo6m",
  live: { fixLed: false },
  draw: () =>
    svg(
      WIDTH,
      HEIGHT,
      board(WIDTH, HEIGHT, PCB_BLUE) +
        hole(8, 8, 3.5) +
        hole(WIDTH - 8, 8, 3.5) +
        hole(8, HEIGHT - 8, 3.5) +
        hole(WIDTH - 8, HEIGHT - 8, 3.5) +
        // NEO-6M module in its metal shield, a backup cell and the antenna's u.FL socket.
        `<rect x="20" y="14" width="44" height="44" rx="2" fill="#c9ccd1" stroke="#8a8f96"/>` +
        text(42, 34, "u-blox", 7, "#2a2f36") +
        text(42, 44, "NEO-6M", 7, "#2a2f36") +
        `<circle cx="84" cy="30" r="12" fill="#b8bcc2" stroke="#7d828a"/>` +
        `<rect x="72" y="52" width="8" height="8" fill="#d4b45a"/><circle cx="76" cy="56" r="2" fill="#7d828a"/>` +
        chip(24, 66, 16, 8, "") +
        led(88, 70, "#22c55e", "fixLed") +
        text(88, 80, "PPS", 5) +
        header(pins, "bottom"),
    ),
};
