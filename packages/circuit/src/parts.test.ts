import { describe, expect, it } from "vitest";
import { PARTS, ldrRatio, partDef, unoSimPin } from "./parts";
import { ANALOG_PART_DEFS } from "./analog/register";
import { LOGIC_PARTS } from "./logic/parts";
import { CATALOG, MODULES } from "./parts/catalog";
import { BOARD_IDS } from "./parts/types";

const GROUPS = [
  "output",
  "input",
  "sensors",
  "displays",
  "motors",
  "communication",
  "power",
  "logic",
  "wiring",
  "analog",
  "boards",
];

/** Every custom element tag in @wokwi/elements 1.9.2 (grep of customElement() in dist/esm). */
const ELEMENTS_1_9_2 = [
  "7segment",
  "analog-joystick",
  "arduino-mega",
  "arduino-nano",
  "arduino-uno",
  "biaxial-stepper",
  "big-sound-sensor",
  "buzzer",
  "dht22",
  "dip-switch-8",
  "ds1307",
  "esp32-devkit-v1",
  "flame-sensor",
  "franzininho",
  "gas-sensor",
  "hc-sr04",
  "heart-beat-sensor",
  "hx711",
  "ili9341",
  "ir-receiver",
  "ir-remote",
  "ks2e-m-dc5",
  "ky-040",
  "lcd1602",
  "lcd2004",
  "led",
  "led-bar-graph",
  "led-ring",
  "membrane-keypad",
  "microsd-card",
  "mpu6050",
  "nano-rp2040-connect",
  "neopixel",
  "neopixel-matrix",
  "ntc-temperature-sensor",
  "photoresistor-sensor",
  "pir-motion-sensor",
  "potentiometer",
  "pushbutton",
  "pushbutton-6mm",
  "resistor",
  "rgb-led",
  "rotary-dialer",
  "servo",
  "slide-potentiometer",
  "slide-switch",
  "small-sound-sensor",
  "ssd1306",
  "stepper-motor",
  "tilt-switch",
].map((t) => `wokwi-${t}`);

describe("part definitions", () => {
  it("covers the beginner parts, the Phase 10 devices, the catalog and the boards", () => {
    for (const type of [
      "arduino-uno",
      "arduino-nano",
      "arduino-mega",
      "arduino-leonardo",
      "esp32-devkit-v1",
      "led",
      "lcd1602-i2c",
      "hc-sr04",
      "7segment",
      "relay",
    ])
      expect(PARTS).toHaveProperty(type);
    // 57 parts drawn by @wokwi/elements (the Leonardo reuses the Uno drawing), the Pico and
    // Pico W, Micro, Pro Mini, ESP32-S3 and C3 DevKits (own drawings), plus the logic parts and breadboards (T14.1), the analog parts
    // (T14.2) and the modules IoTSprout draws itself.
    expect(Object.keys(PARTS)).toHaveLength(
      63 + LOGIC_PARTS.length + ANALOG_PART_DEFS.length + MODULES.length,
    );
    for (const def of MODULES) expect(PARTS[def.type]).toBe(def);
    for (const def of LOGIC_PARTS) expect(PARTS[def.type]).toBe(def);
  });

  it("uses every @wokwi/elements component", () => {
    const elements = new Set(Object.values(PARTS).map((d) => d.element));
    for (const tag of ELEMENTS_1_9_2) expect(elements).toContain(tag);
  });

  it.each(Object.values(PARTS))(
    "$type has unique pins inside its bounds, and behaviors use real pins",
    (def) => {
      const names = def.pins.map((p) => p.name);
      expect(new Set(names).size).toBe(names.length);
      for (const p of def.pins) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(def.width + 1);
        expect(p.y).toBeGreaterThanOrEqual(0);
      }
      for (const b of def.behaviors) {
        const used = Object.entries(b)
          .filter(([k, v]) => typeof v === "string" && k !== "kind" && k !== "channel")
          .map(([, v]) => v);
        for (const pin of used) expect(names).toContain(pin);
      }
      expect(def.element).toMatch(
        def.logic ||
          def.strips ||
          def.analog ||
          def.draw ||
          def.group === "wiring" ||
          def.type.startsWith("pi-pico")
          ? /^iotsprout-/
          : /^wokwi-/,
      );
      expect(GROUPS).toContain(def.group);
      expect(def.width).toBeGreaterThan(0);
      expect(def.height).toBeGreaterThan(0);
      if (def.model) expect(def.model).toMatch(/^[a-z0-9-]+$/);
    },
  );

  it("maps Uno header names to simulator pins", () => {
    expect(unoSimPin("13")).toBe("D13");
    expect(unoSimPin("0")).toBe("D0");
    expect(unoSimPin("A3")).toBe("A3");
    expect(unoSimPin("GND.1")).toBeUndefined();
    expect(unoSimPin("14")).toBeUndefined();
  });

  it("photoresistor gives more voltage in more light", () => {
    expect(ldrRatio(10)).toBeLessThan(ldrRatio(100));
    expect(ldrRatio(100)).toBeLessThan(ldrRatio(1000));
  });

  it.each(CATALOG)("catalog part $type has behaviors, a device model or is a board", (def) => {
    expect(def.behaviors.length > 0 || def.model !== undefined || !!def.board).toBe(true);
  });

  it.each(BOARD_IDS)("board %s has a board part whose id and engine match", (id) => {
    const bd = partDef(id).board!;
    expect(bd.id).toBe(id);
    expect(bd.engine).toMatch(
      /^(uno|nano|mega|leonardo|micro|promini|rp2040|picow|nanoconnect|attiny85|esp32)$/,
    );
    expect(bd.fqbn).toMatch(/^[\w]+:[\w]+:[\w]+/);
    // Every header pin the board maps reaches a real pin of the part.
    const names = partDef(id).pins.map((p) => p.name);
    for (const group of bd.internal) for (const pin of group) expect(names).toContain(pin);
    expect(names.some((n) => bd.simPin(n) !== undefined)).toBe(true);
  });

  it("maps the Nano RP2040 Connect and Franzininho headers to simulator pins", () => {
    const connect = partDef("nano-rp2040-connect").board!;
    expect(connect.simPin("D13")).toBe("D6"); // GPIO 6, the on-board LED
    expect(connect.simPin("A0")).toBe("A0"); // GPIO 26
    expect(connect.simPin("A6")).toBeUndefined(); // on the WiFi module
    const tiny = partDef("franzininho").board!;
    expect(tiny.simPin("PB1")).toBe("D1");
    expect(tiny.supply("VCC.2")).toBe(5);
  });

  it("rejects unknown types", () => {
    expect(() => partDef("flux-capacitor")).toThrow(/Unknown part type/);
  });
});
