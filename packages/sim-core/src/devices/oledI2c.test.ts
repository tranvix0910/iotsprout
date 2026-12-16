import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { attachModel } from "./models";
import type { Ssd1306 } from "./ssd1306";

const wired = { GND: "low", VCC: "high", SCL: "A5", SDA: "A4" };

describe("4-pin SSD1306 OLED module (I2C)", () => {
  it("answers Adafruit_SSD1306 at 0x3C on SDA/SCL and posts its pixels", () => {
    const runner = runFixture("oled");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "ssd1306-i2c", { pins: wired, props: { address: 0x3c } })!;
    runner.runFor(400);
    expect(out()).toBe("ok\r\n");
    const oled = instance.device as Ssd1306;
    expect(oled.pixel(100, 40)).toBe(true); // fillCircle(100, 40, 10)
    expect(oled.pixel(25, 27)).toBe(false); // inside drawRect(10, 20, 30, 15)
    const { pixels } = instance.view!() as { pixels: Uint8Array };
    expect(pixels).toHaveLength(128 * 64);
    expect(pixels[40 * 128 + 100]).toBe(1);
    expect(pixels[27 * 128 + 25]).toBe(0);
  });

  it("stays dark at another address or with SDA and SCL swapped", () => {
    for (const binding of [
      { pins: wired, props: { address: 0x3d } },
      { pins: { ...wired, SCL: "A4", SDA: "A5" }, props: { address: 0x3c } },
    ]) {
      const runner = runFixture("oled");
      const oled = attachModel(runner, "ssd1306-i2c", binding)!.device as Ssd1306;
      runner.runFor(400);
      expect(oled.displayOn).toBe(false);
      expect(oled.pixel(100, 40)).toBe(false);
    }
  });
});
