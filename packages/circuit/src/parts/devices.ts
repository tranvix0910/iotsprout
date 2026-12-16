import type { PartDef } from "./types";

// These parts talk to the sketch over a bus or a timed protocol, so they have no resolver
// behaviors; the sim-core device models named in `model` run them.
// Pin positions and sizes measured in Chrome from @wokwi/elements 1.9.2 (el.pinInfo).

/** 16x2 character LCD with a PCF8574 I2C backpack (element rendered with pins="i2c"). */
export const lcd1602: PartDef = {
  type: "lcd1602-i2c",
  element: "wokwi-lcd1602",
  label: "LCD 16x2 (I2C)",
  keywords: "display text character liquidcrystal",
  group: "displays",
  width: 302.36,
  height: 136.06,
  pins: [
    { name: "GND", kind: "ground", x: 4, y: 32 },
    { name: "VCC", kind: "power", x: 4, y: 41.5 },
    { name: "SDA", kind: "digital", x: 4, y: 51 },
    { name: "SCL", kind: "digital", x: 4, y: 60.5 },
  ],
  behaviors: [],
  model: "lcd1602-i2c",
  defaults: { pins: "i2c", address: 0x27 },
};

/** 128x64 SSD1306 OLED. Only the I2C pins (DATA = SDA, CLK = SCL) are used. */
export const ssd1306: PartDef = {
  type: "ssd1306",
  element: "wokwi-ssd1306",
  label: "OLED 128x64 (SSD1306)",
  keywords: "display screen graphics pixels i2c",
  group: "displays",
  width: 150,
  height: 116,
  pins: [
    { name: "DATA", kind: "digital", x: 36.5, y: 12.5 },
    { name: "CLK", kind: "digital", x: 45.5, y: 12.5 },
    { name: "DC", kind: "digital", x: 54.5, y: 12.5 },
    { name: "RST", kind: "digital", x: 64.5, y: 12.5 },
    { name: "CS", kind: "digital", x: 74.5, y: 12.5 },
    { name: "3V3", kind: "power", x: 83.5, y: 12.5 },
    { name: "VIN", kind: "power", x: 93.5, y: 12.5 },
    { name: "GND", kind: "ground", x: 103.5, y: 12 },
  ],
  behaviors: [],
  model: "ssd1306",
  defaults: { address: 0x3c },
};

/** DHT22 temperature and humidity sensor. SDA is its single data wire. */
export const dht22: PartDef = {
  type: "dht22",
  element: "wokwi-dht22",
  label: "DHT22 sensor",
  keywords: "temperature humidity weather am2302",
  group: "sensors",
  width: 57.07,
  height: 116.73,
  pins: [
    { name: "VCC", kind: "power", x: 15, y: 114.9 },
    { name: "SDA", kind: "digital", x: 24.5, y: 114.9 },
    { name: "NC", kind: "passive", x: 34.1, y: 114.9 },
    { name: "GND", kind: "ground", x: 43.8, y: 114.9 },
  ],
  behaviors: [],
  model: "dht22",
  defaults: { temperature: 24, humidity: 40 },
};

/** One WS2812 NeoPixel. Chain several by wiring DOUT to the next DIN. */
export const neopixel: PartDef = {
  type: "neopixel",
  element: "wokwi-neopixel",
  label: "NeoPixel (WS2812)",
  keywords: "led rgb ws2812 addressable",
  group: "output",
  width: 21.4,
  height: 18.89,
  pins: [
    { name: "VDD", kind: "power", x: 1, y: 3.5 },
    { name: "DOUT", kind: "digital", x: 1, y: 14 },
    { name: "VSS", kind: "ground", x: 21, y: 14 },
    { name: "DIN", kind: "digital", x: 21, y: 3.5 },
  ],
  behaviors: [],
  model: "neopixel",
};

/** HC-SR04 ultrasonic distance sensor; `distance` is in cm. */
export const hcSr04: PartDef = {
  type: "hc-sr04",
  element: "wokwi-hc-sr04",
  label: "Ultrasonic sensor (HC-SR04)",
  keywords: "distance sonar range",
  group: "sensors",
  width: 170.08,
  height: 94.48,
  pins: [
    { name: "VCC", kind: "power", x: 71.3, y: 94.5 },
    { name: "TRIG", kind: "digital", x: 81.3, y: 94.5 },
    { name: "ECHO", kind: "digital", x: 91.3, y: 94.5 },
    { name: "GND", kind: "ground", x: 101.3, y: 94.5 },
  ],
  behaviors: [],
  model: "hc-sr04",
  defaults: { distance: 100 },
};
