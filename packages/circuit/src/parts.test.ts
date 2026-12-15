import { describe, expect, it } from "vitest";
import { PARTS, ldrRatio, partDef, unoSimPin } from "./parts";

describe("part definitions", () => {
  it("covers the beginner parts and the Phase 10 devices", () => {
    expect(Object.keys(PARTS).sort()).toEqual([
      "arduino-uno",
      "buzzer",
      "dht22",
      "hc-sr04",
      "lcd1602-i2c",
      "led",
      "neopixel",
      "photoresistor",
      "potentiometer",
      "pushbutton",
      "resistor",
      "rgb-led",
      "servo",
      "slide-switch",
      "ssd1306",
    ]);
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

  it("rejects unknown types", () => {
    expect(() => partDef("flux-capacitor")).toThrow(/Unknown part type/);
  });
});
