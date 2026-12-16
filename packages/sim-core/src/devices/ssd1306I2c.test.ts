import { describe, expect, it, vi } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { Ssd1306I2c } from "./ssd1306I2c";

vi.setConfig({ testTimeout: 30_000 });

const wired = { vcc: "high", gnd: "low", scl: "A5", sda: "A4" };

describe("SSD1306 4-pin I2C OLED (Adafruit SSD1306)", () => {
  it("draws what the sketch sends when wired to A4/A5", () => {
    const runner = runFixture("oled");
    const out = collectSerial(runner);
    const oled = new Ssd1306I2c(runner, wired);
    runner.runFor(300);
    expect(out().trim()).toBe("ok");
    const d = oled.display;
    expect(d.displayOn).toBe(true);
    // oled.ino: drawPixel(127, 63), a 30x15 rectangle at (10, 20), a filled circle r=10 at (100, 40).
    expect(d.pixel(127, 63)).toBe(true);
    expect(d.pixel(10, 20)).toBe(true);
    expect(d.pixel(39, 34)).toBe(true);
    expect(d.pixel(25, 27)).toBe(false); // inside the outline
    expect(d.pixel(100, 40)).toBe(true);
    expect(d.pixel(100, 51)).toBe(false); // just outside the circle
  });

  it("does not answer when SDA and SCL are swapped or power is missing", () => {
    for (const pins of [
      { ...wired, sda: "A5", scl: "A4" },
      { ...wired, vcc: undefined },
    ]) {
      const runner = runFixture("oled");
      const out = collectSerial(runner);
      const oled = new Ssd1306I2c(runner, pins);
      runner.runFor(100);
      expect(oled.connected).toBe(false);
      // Adafruit_SSD1306.begin() does not check for an ACK, so the sketch carries on; the panel
      // just never receives anything.
      expect(out().trim()).toBe("ok");
      expect(oled.display.displayOn).toBe(false);
    }
  });

  it("answers at 0x3D when the address jumper is moved", () => {
    const runner = runFixture("oled"); // the sketch asks for 0x3C
    const out = collectSerial(runner);
    const oled = new Ssd1306I2c(runner, wired, 0x3d);
    runner.runFor(100);
    expect(out().trim()).toBe("ok");
    expect(oled.display.displayOn).toBe(false);
  });
});
