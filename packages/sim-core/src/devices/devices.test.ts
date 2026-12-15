import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { Dht22, dht22Frame } from "./dht22";
import { HcSr04, echoMicros } from "./hcsr04";
import { LCD_I2C_ADDRESS, Lcd1602 } from "./lcd1602";
import { SSD1306_I2C_ADDRESS, Ssd1306 } from "./ssd1306";
import { Ws2812Strip } from "./ws2812";

describe("LCD 16x2 over I2C (LiquidCrystal_I2C)", () => {
  it("shows the printed text, cursor and backlight", () => {
    const runner = runFixture("lcd_i2c");
    const lcd = new Lcd1602();
    runner.addI2CDevice(LCD_I2C_ADDRESS, lcd);
    // LiquidCrystal_I2C waits about 1 s in init() before it talks to the display.
    runner.runFor(1300);
    expect(lcd.text()).toEqual(["Hello, IoTSprout", "  Line two!     "]);
    expect(lcd.backlight).toBe(true);
    expect(lcd.displayOn).toBe(true);
    expect(lcd.cursor()).toEqual({ row: 1, col: 11, visible: true, blink: false });
  });

  it("handles clear, home and wrapping by command", () => {
    const lcd = new Lcd1602();
    // Drive the HD44780 nibbles directly: RS=bit0, EN=bit2, backlight=bit3, data=bits 4–7.
    const send = (value: number, rs: boolean) => {
      for (const n of [value >> 4, value & 0xf]) {
        const b = (n << 4) | 0x08 | (rs ? 1 : 0);
        lcd.write(b | 0x04);
        lcd.write(b);
      }
    };
    for (const n of [0x3, 0x3, 0x3, 0x2]) {
      lcd.write((n << 4) | 0x04);
      lcd.write(n << 4);
    }
    send(0x0c, false);
    for (const c of "AB") send(c.charCodeAt(0), true);
    expect(lcd.text()[0]).toBe("AB              ");
    send(0x01, false);
    expect(lcd.text()[0]).toBe(" ".repeat(16));
    send(0x80 | 0x4f, false); // line 2, column 15
    send(0x5a, true);
    expect(lcd.text()[1]).toBe(" ".repeat(15) + "Z");
  });
});

describe("SSD1306 OLED over I2C (Adafruit_SSD1306)", () => {
  it("draws text and shapes into the framebuffer", () => {
    const runner = runFixture("oled");
    const out = collectSerial(runner);
    const oled = new Ssd1306();
    runner.addI2CDevice(SSD1306_I2C_ADDRESS, oled);
    runner.runFor(400);
    expect(out()).toBe("ok\r\n");
    expect(oled.displayOn).toBe(true);
    // drawRect(10, 20, 30, 15): corners and edges lit, inside dark.
    for (const [x, y] of [
      [10, 20],
      [39, 20],
      [10, 34],
      [39, 34],
      [25, 20],
      [10, 27],
    ] as const)
      expect(oled.pixel(x, y)).toBe(true);
    expect(oled.pixel(25, 27)).toBe(false);
    // fillCircle(100, 40, 10): centre and near the edge lit, outside dark.
    expect(oled.pixel(100, 40)).toBe(true);
    expect(oled.pixel(109, 40)).toBe(true);
    expect(oled.pixel(100, 52)).toBe(false);
    expect(oled.pixel(127, 63)).toBe(true);
    // "Hi" in the 5x7 font occupies the top-left corner.
    const text = oled
      .pixels()
      .slice(0, 8)
      .flatMap((row) => row.slice(0, 12));
    expect(text.filter(Boolean).length).toBeGreaterThan(10);
    expect(oled.pixels().flat().filter(Boolean).length).toBeLessThan(600);
  });

  it("starts dark with no sketch", () => {
    expect(new Ssd1306().pixel(0, 0)).toBe(false);
  });
});

describe("DHT22 (DHT sensor library)", () => {
  it("encodes negative temperatures with the sign bit and a checksum", () => {
    expect(dht22Frame(-10.1, 65.2)).toEqual([
      0x02,
      0x8c,
      0x80,
      0x65,
      (0x02 + 0x8c + 0x80 + 0x65) & 0xff,
    ]);
  });

  it("is read by the library, and follows changed values", () => {
    const runner = runFixture("dht22");
    const out = collectSerial(runner);
    const dht = new Dht22(runner, "D2");
    dht.temperature = 23.4;
    dht.humidity = 56.7;
    runner.runFor(500);
    expect(out()).toBe("T=23.4 H=56.7\r\n");
    dht.temperature = -5.5;
    dht.humidity = 12;
    runner.runFor(2000);
    expect(out()).toBe("T=23.4 H=56.7\r\nT=-5.5 H=12.0\r\n");
  });

  it("reads nan when no sensor is connected", () => {
    const runner = runFixture("dht22");
    const out = collectSerial(runner);
    runner.runFor(500);
    expect(out()).toBe("T=nan H=nan\r\n");
  });
});

describe("WS2812 NeoPixel strip (Adafruit_NeoPixel)", () => {
  it("decodes the colour of each LED and updates on every show()", () => {
    const runner = runFixture("neopixel");
    const strip = new Ws2812Strip(runner, "D6", 4);
    runner.runFor(10);
    expect(strip.pixels).toEqual([
      { r: 255, g: 0, b: 0 },
      { r: 0, g: 255, b: 0 },
      { r: 0, g: 0, b: 255 },
      { r: 0x12, g: 0x34, b: 0x56 },
    ]);
    runner.runFor(30);
    expect(strip.pixels[0]).toEqual({ r: 1, g: 2, b: 3 });
    expect(strip.pixels[3]).toEqual({ r: 0x12, g: 0x34, b: 0x56 });
  });

  it("ignores LEDs past the end of a shorter strip", () => {
    const runner = runFixture("neopixel");
    const strip = new Ws2812Strip(runner, "D6", 2);
    runner.runFor(10);
    expect(strip.pixels).toEqual([
      { r: 255, g: 0, b: 0 },
      { r: 0, g: 255, b: 0 },
    ]);
  });
});

describe("WS2812 decoding without a reset gap", () => {
  it("keeps only one frame of bytes while the pin toggles without pause", () => {
    const runner = runFixture("blink");
    const strip = new Ws2812Strip(runner, "D6", 2);
    const internal = strip as unknown as { incoming: number[] };
    // Drive D6 as an output and toggle it with no clock events running, so no latch happens.
    const { DDR, PORT: portd } = runner.ports.D.portConfig;
    runner.cpu.writeData(DDR, 0x40);
    for (let i = 0; i < 2000; i++) {
      runner.cpu.writeData(portd, i % 2 ? 0x40 : 0);
      runner.cpu.cycles += 4;
    }
    expect(internal.incoming.length).toBeLessThanOrEqual(6);
  });
});

describe("HC-SR04 ultrasonic sensor (pulseIn)", () => {
  const readings = (distance: number) => {
    const runner = runFixture("hcsr04");
    const out = collectSerial(runner);
    const sensor = new HcSr04(runner, "D9", "D10");
    sensor.distance = distance;
    runner.runFor(150);
    return out().trim().split(/\r\n/).map(Number);
  };

  it.each([10, 50, 200])("echo pulse matches %i cm", (cm) => {
    const values = readings(cm);
    expect(values.length).toBeGreaterThanOrEqual(2);
    for (const v of values)
      expect(Math.abs(v - echoMicros(cm))).toBeLessThan(echoMicros(cm) * 0.02 + 10);
  });

  it("sends the 38 ms no-echo pulse out of range, which pulseIn's 30 ms timeout reads as 0", () => {
    const values = readings(500);
    expect(values.length).toBeGreaterThanOrEqual(1);
    for (const v of values) expect(v).toBe(0);
  });
});
