import type { PartDef } from "../types";
import {
  PCB_BLACK,
  PCB_BLUE,
  PCB_RED,
  board,
  chip,
  header,
  hole,
  led,
  row,
  svg,
  text,
} from "./art";

// Small sensor modules drawn from their datasheet outlines: DHT11, DS18B20, capacitive soil
// moisture v1.2, TTP223 touch and the 3-channel TCRT5000 line tracker.

const DHT_W = 60;
const DHT_H = 90;
const dhtPins = row(
  [
    ["VCC", "power"],
    ["DATA", "digital"],
    ["GND", "ground"],
  ],
  { x: 20, y: DHT_H },
);

/** DHT11 on a 3-pin breakout (10 kΩ pull-up on board): whole °C and % RH, 1 reading a second. */
export const dht11: PartDef = {
  type: "dht11",
  element: "iotsprout-dht11",
  label: "DHT11 sensor",
  keywords: "temperature humidity weather dht11",
  group: "sensors",
  width: DHT_W,
  height: DHT_H,
  pins: dhtPins,
  behaviors: [],
  model: "dht11",
  defaults: { temperature: 24, humidity: 40 },
  draw: () => {
    // The blue DHT11 housing (15.5 x 12 mm) with its grille of slots.
    const slots = Array.from({ length: 5 }, (_, r) =>
      Array.from(
        { length: 3 },
        (_, c) =>
          `<rect x="${17 + c * 9}" y="${12 + r * 9}" width="6" height="5" rx="1" fill="#1b4f86"/>`,
      ).join(""),
    ).join("");
    return svg(
      DHT_W,
      DHT_H,
      board(DHT_W, DHT_H, PCB_BLUE) +
        `<rect x="12" y="6" width="36" height="52" rx="3" fill="#4a90d9" stroke="#2c5f99"/>` +
        slots +
        text(30, 66, "DHT11", 6) +
        header(dhtPins, "bottom"),
    );
  },
};

const DS_W = 50;
const DS_H = 70;
const dsPins = row(
  [
    ["GND", "ground"],
    ["DQ", "digital"],
    ["VDD", "power"],
  ],
  { x: 10, y: DS_H },
);

/**
 * DS18B20 1-Wire thermometer on a breakout with the 4.7 kΩ DQ pull-up. Sensors on one pin share
 * the line; each has its own 64-bit ROM code.
 */
export const ds18b20: PartDef = {
  type: "ds18b20",
  element: "iotsprout-ds18b20",
  label: "DS18B20 temperature sensor",
  keywords: "temperature 1-wire onewire dallas thermometer ds18b20",
  group: "sensors",
  width: DS_W,
  height: DS_H,
  pins: dsPins,
  behaviors: [],
  model: "ds18b20",
  defaults: { temperature: 22 },
  draw: () =>
    svg(
      DS_W,
      DS_H,
      board(DS_W, DS_H, PCB_RED) +
        // TO-92 package: flat face with its marking, legs down to the board.
        `<path d="M8,30 V12 A17,9 0 0 1 42,12 V30 Z" fill="#1c1e21"/>` +
        text(25, 22, "DS18B20", 5.5, "#c9ccd1") +
        `<path d="M15,30 V38 M25,30 V38 M35,30 V38" stroke="#b8bcc2" stroke-width="1.5"/>` +
        // The 4.7 kΩ pull-up resistor.
        `<rect x="14" y="42" width="22" height="7" rx="3" fill="#d9c7a0"/><path d="M19,42 V49 M23,42 V49 M31,42 V49" stroke="#7a4a1a" stroke-width="1.2"/>` +
        header(dsPins, "bottom"),
    ),
};

const SOIL_W = 200;
const SOIL_H = 50;
const soilPins = row(
  [
    ["GND", "ground"],
    ["VCC", "power"],
    ["AOUT", "analog"],
  ],
  { x: 0, y: 10 },
  "y",
);

/**
 * Capacitive soil moisture sensor v1.2: AOUT falls from about 3.0 V in dry soil to 1.2 V in
 * water. `moisture` is 0–100 %.
 */
export const soilMoisture: PartDef = {
  type: "soil-moisture",
  element: "iotsprout-soil-moisture",
  label: "Soil moisture sensor",
  keywords: "soil moisture water plant garden capacitive",
  group: "sensors",
  width: SOIL_W,
  height: SOIL_H,
  pins: soilPins,
  behaviors: [],
  model: "soil-moisture",
  defaults: { moisture: 30 },
  draw: () =>
    svg(
      SOIL_W,
      SOIL_H,
      // The board narrows into the probe blade that goes in the soil.
      `<path d="M0.5,4.5 a4,4 0 0 1 4,-4 H70 L80,10 H185 L199.5,25 L185,40 H80 L70,49.5 H4.5 a4,4 0 0 1 -4,-4 Z" fill="${PCB_BLACK}" stroke="#0b1320" stroke-opacity="0.4"/>` +
        chip(26, 8, 16, 12, "555") +
        `<rect x="48" y="30" width="12" height="8" rx="1" fill="#1c1e21"/>` +
        text(36, 34, "v1.2", 5, "#d4d7dc") +
        `<path d="M90,25 H175" stroke="#d4b45a" stroke-width="1" stroke-dasharray="3 2"/>` +
        text(130, 21, "Capacitive Soil Moisture", 5.5, "#ffffff") +
        // Line marking how deep it may go in the soil.
        `<path d="M110,13 V37" stroke="#ffffff" stroke-width="0.8"/>` +
        header(soilPins, "left"),
    ),
};

const TOUCH_W = 50;
const TOUCH_H = 40;
const touchPins = row(
  [
    ["SIG", "digital"],
    ["VCC", "power"],
    ["GND", "ground"],
  ],
  { x: 0, y: 10 },
  "y",
);

/**
 * TTP223 capacitive touch module. SIG is HIGH while the pad is touched; jumper A (`activeLow`)
 * inverts it and jumper B (`toggle`) makes each touch flip it. Tap the pad while running.
 */
export const ttp223: PartDef = {
  type: "ttp223",
  element: "iotsprout-ttp223",
  label: "Touch sensor (TTP223)",
  keywords: "touch capacitive button ttp223",
  group: "sensors",
  width: TOUCH_W,
  height: TOUCH_H,
  pins: touchPins,
  behaviors: [],
  model: "ttp223",
  defaults: { activeLow: false, toggle: false },
  live: { ledSignal: false },
  draw: () =>
    svg(
      TOUCH_W,
      TOUCH_H,
      board(TOUCH_W, TOUCH_H, PCB_RED) +
        // The touch pad: the round copper area. `data-press` makes it a canvas button.
        `<g data-press="" tabindex="0" role="button" aria-label="Touch pad" style="cursor:pointer">` +
        `<circle cx="32" cy="20" r="13" fill="#c98a5a" stroke="#8a5a32"/>` +
        `<circle cx="32" cy="20" r="9" fill="#d9a06e"/></g>` +
        led(14, 34, "#ff3b30", "ledSignal") +
        header(touchPins, "left"),
    ),
};

const LINE_W = 100;
const LINE_H = 70;
const linePins = row(
  [
    ["VCC", "power"],
    ["GND", "ground"],
    ["OUT1", "digital"],
    ["OUT2", "digital"],
    ["OUT3", "digital"],
  ],
  { x: 30, y: 0 },
);

/** A TCRT5000 reflective sensor seen from below: IR LED (blue) and phototransistor (black). */
const tcrt = (x: number) =>
  `<rect x="${x - 9}" y="44" width="18" height="10" rx="1" fill="#2a2d31"/>` +
  `<circle cx="${x - 4.5}" cy="49" r="3.5" fill="#3b6fd6"/><circle cx="${x + 4.5}" cy="49" r="3.5" fill="#111"/>`;

/**
 * 3-channel IR line-tracking module (TCRT5000 + LM393 per channel). Each OUT is LOW over white
 * ground (its LED lit) and HIGH over a black line; `line1`–`line3` put a line under a sensor.
 */
export const lineSensor: PartDef = {
  type: "line-sensor",
  element: "iotsprout-line-sensor",
  label: "Line tracking sensor (3-channel)",
  keywords: "line follower tracking ir tcrt5000 robot reflective",
  group: "sensors",
  width: LINE_W,
  height: LINE_H,
  pins: linePins,
  behaviors: [],
  model: "line-sensor",
  defaults: { line1: false, line2: false, line3: false },
  live: { ledPower: false, ledSignal1: false, ledSignal2: false, ledSignal3: false },
  draw: () =>
    svg(
      LINE_W,
      LINE_H,
      board(LINE_W, LINE_H, PCB_BLUE) +
        hole(10, 10, 3.5) +
        hole(LINE_W - 10, 10, 3.5) +
        chip(8, 26, 22, 10, "LM393") +
        led(10, 60, "#ff3b30", "ledPower") +
        [25, 50, 75].map((x, i) => tcrt(x) + led(x, 39, "#22c55e", `ledSignal${i + 1}`)).join("") +
        text(90, 60, "PWR", 4, "#fff", "end") +
        header(linePins, "top"),
    ),
};

const LINE5_W = 140;
const line5Pins = row(
  [
    ["VCC", "power"],
    ["GND", "ground"],
    ["OUT1", "digital"],
    ["OUT2", "digital"],
    ["OUT3", "digital"],
    ["OUT4", "digital"],
    ["OUT5", "digital"],
  ],
  { x: 40, y: 0 },
);

/**
 * 5-channel IR line-tracking bar (five TCRT5000 + LM393 channels, 15 mm apart), as on most
 * line-follower car kits. Same logic as the 3-channel module: OUT is HIGH over a black line.
 */
export const lineSensor5: PartDef = {
  type: "line-sensor-5",
  element: "iotsprout-line-sensor-5",
  label: "Line tracking sensor (5-channel)",
  keywords: "line follower tracking ir tcrt5000 robot reflective 5 channel array bar",
  group: "sensors",
  width: LINE5_W,
  height: LINE_H,
  pins: line5Pins,
  behaviors: [],
  model: "line-sensor-5",
  defaults: { line1: false, line2: false, line3: false, line4: false, line5: false },
  live: {
    ledPower: false,
    ledSignal1: false,
    ledSignal2: false,
    ledSignal3: false,
    ledSignal4: false,
    ledSignal5: false,
  },
  draw: () =>
    svg(
      LINE5_W,
      LINE_H,
      board(LINE5_W, LINE_H, PCB_BLUE) +
        hole(10, 10, 3.5) +
        hole(LINE5_W - 10, 10, 3.5) +
        chip(8, 26, 22, 10, "LM393") +
        led(10, 60, "#ff3b30", "ledPower") +
        [30, 50, 70, 90, 110]
          .map((x, i) => tcrt(x) + led(x, 39, "#22c55e", `ledSignal${i + 1}`))
          .join("") +
        text(130, 60, "PWR", 4, "#fff", "end") +
        header(line5Pins, "top"),
    ),
};
