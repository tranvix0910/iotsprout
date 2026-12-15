import { describe, expect, it } from "vitest";
import { PARTS, ldrRatio, partDef, unoSimPin } from "./parts";
import { CATALOG } from "./parts/catalog";

const GROUPS = [
  "output",
  "input",
  "sensors",
  "displays",
  "motors",
  "communication",
  "power",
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
  it("covers the beginner parts, the Phase 10 devices, the catalog and the three AVR boards", () => {
    for (const type of [
      "arduino-uno",
      "arduino-nano",
      "arduino-mega",
      "led",
      "lcd1602-i2c",
      "hc-sr04",
      "7segment",
      "relay",
    ])
      expect(PARTS).toHaveProperty(type);
    expect(Object.keys(PARTS)).toHaveLength(55);
  });

  it("uses every @wokwi/elements component except the boards done elsewhere", () => {
    const elements = new Set(Object.values(PARTS).map((d) => d.element));
    // The ESP32 DevKit comes with its own simulator (catalog-esp32).
    const elsewhere = ["wokwi-esp32-devkit-v1"];
    for (const tag of ELEMENTS_1_9_2.filter((t) => !elsewhere.includes(t)))
      expect(elements).toContain(tag);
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
      expect(def.element).toMatch(/^wokwi-/);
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

  it.each(CATALOG)("catalog part $type has behaviors or names a device model", (def) => {
    expect(def.behaviors.length > 0 || def.model !== undefined).toBe(true);
  });

  it("rejects unknown types", () => {
    expect(() => partDef("flux-capacitor")).toThrow(/Unknown part type/);
  });
});
