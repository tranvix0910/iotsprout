import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { Ili9341 } from "./ili9341";
import { LCD_I2C_ADDRESS, Lcd2004I2c } from "./lcd1602";
import { LcdParallel } from "./lcdParallel";
import { attachModel } from "./models";
import { RotaryEncoder } from "./rotaryEncoder";
import { SevenSegmentMux } from "./sevenSegment";
import { Ws2812Strip } from "./ws2812";

// Segment bitmasks, bit 0 = A … bit 6 = G, bit 7 = DP.
const DIGIT = { 1: 0x06, 2: 0x5b, 3: 0x4f, 4: 0x66, 8: 0x7f, A: 0x77, b: 0x7c, "-": 0x40 };
const segmentPins = {
  segments: { A: "D2", B: "D3", C: "D4", D: "D5", E: "D6", F: "D7", G: "D8", DP: "D9" },
  digits: ["D10", "D11", "D12", "D13"],
} as const;

describe("4-digit 7-segment display (SevSeg)", () => {
  it("shows 12.34 on a common-cathode display", () => {
    const runner = runFixture("sevseg_cc");
    const display = new SevenSegmentMux(
      runner,
      { segments: segmentPins.segments, digits: [...segmentPins.digits] },
      "cathode",
    );
    runner.runFor(50);
    display.sample();
    runner.runFor(100);
    expect(display.digits().digits).toEqual([DIGIT[1], DIGIT[2] | 0x80, DIGIT[3], DIGIT[4]]);
  });

  it("shows Ab-8 on a common-anode display", () => {
    const runner = runFixture("sevseg_ca");
    const display = new SevenSegmentMux(
      runner,
      { segments: segmentPins.segments, digits: [...segmentPins.digits] },
      "anode",
    );
    runner.runFor(50);
    display.sample();
    runner.runFor(100);
    expect(display.digits().digits).toEqual([DIGIT.A, DIGIT.b, DIGIT["-"], DIGIT[8]]);
  });

  it("shares on-time between multiplexed digits", () => {
    const runner = runFixture("sevseg_cc");
    const display = new SevenSegmentMux(
      runner,
      { segments: segmentPins.segments, digits: [...segmentPins.digits] },
      "cathode",
    );
    runner.runFor(50);
    display.sample();
    runner.runFor(100);
    // SevSeg lights each digit in turn, so a lit segment glows for about a quarter of the time.
    const { brightness } = display.sample();
    const b = brightness[0]![1]!; // digit 1, segment B
    expect(b).toBeGreaterThan(0.15);
    expect(b).toBeLessThan(0.3);
    expect(brightness[0]![0]).toBe(0); // "1" has no segment A
  });

  it("a common-cathode sketch on a common-anode display lights the idle segments", () => {
    const runner = runFixture("sevseg_cc");
    const display = new SevenSegmentMux(
      runner,
      { segments: segmentPins.segments, digits: [...segmentPins.digits] },
      "anode",
    );
    runner.runFor(50);
    display.sample();
    runner.runFor(100);
    // Idle digits sit HIGH and idle segments LOW, which forward-biases every reversed LED.
    expect(display.digits().digits.every((mask) => mask !== 0)).toBe(true);
  });
});

describe("LCD 16x2 on the parallel header (LiquidCrystal, 4-bit)", () => {
  it("shows text, a custom character and the blinking cursor", () => {
    const runner = runFixture("lcd_parallel");
    const lcd = new LcdParallel(runner, {
      rs: "D12",
      e: "D11",
      d4: "D5",
      d5: "D4",
      d6: "D3",
      d7: "D2",
    });
    runner.runFor(200);
    expect(lcd.text()).toEqual(["Parallel LCD    ", "  4-bit mode    "]);
    expect(lcd.codeAt(1, 0)).toBe(0);
    expect([...lcd.cgram.slice(0, 8)]).toEqual([0, 0x0a, 0x1f, 0x1f, 0x0e, 0x04, 0, 0]);
    expect(lcd.displayOn).toBe(true);
    expect(lcd.cursor()).toEqual({ row: 1, col: 12, visible: false, blink: true });
  });
});

describe("LCD 20x4 on the parallel header (LiquidCrystal, 8-bit)", () => {
  it("uses the 4-row DDRAM layout", () => {
    const runner = runFixture("lcd2004_parallel");
    const lcd = new LcdParallel(
      runner,
      {
        rs: "D12",
        e: "D11",
        d0: "D2",
        d1: "D3",
        d2: "D4",
        d3: "D5",
        d4: "D6",
        d5: "D7",
        d6: "D8",
        d7: "D9",
      },
      20,
      4,
    );
    runner.runFor(200);
    expect(lcd.text()).toEqual([
      "Row 0 of a 20x4     ",
      " Row 1 of a 20x4    ",
      "  Row 2 of a 20x4   ",
      "   Row 3 of a 20x4 !",
    ]);
  });
});

describe("LCD 20x4 over I2C (LiquidCrystal_I2C)", () => {
  it("shows all four rows; text past DDRAM 0x67 wraps to 0x00 as on hardware", () => {
    const runner = runFixture("lcd2004_i2c");
    const lcd = new Lcd2004I2c();
    runner.addI2CDevice(LCD_I2C_ADDRESS, lcd);
    runner.runFor(1300);
    // The last line is 21 characters: row 3 ends at DDRAM 0x67, so the "9" lands at 0x00.
    expect(lcd.text()).toEqual([
      "90x4 over I2C       ",
      "Second line         ",
      "Third line          ",
      "Fourth line, col 0-1",
    ]);
    expect(lcd.backlight).toBe(true);
  });
});

describe("ILI9341 TFT (Adafruit_ILI9341)", () => {
  it("draws rectangles and pixels in both rotations", () => {
    const runner = runFixture("ili9341");
    const out = collectSerial(runner);
    const tft = new Ili9341(runner, { cs: "D10", dc: "D9", rst: "D8" });
    runner.setSPIDevice(tft.transfer);
    runner.runFor(3000);
    expect(out()).toBe("ok\r\n");
    expect(tft.displayOn).toBe(true);
    expect(tft.sleeping).toBe(false);
    const red = { r: 255, g: 0, b: 0 };
    expect(tft.rgb(10, 20)).toEqual(red);
    expect(tft.rgb(39, 59)).toEqual(red);
    expect(tft.rgb(40, 20)).toEqual({ r: 0, g: 0, b: 0 });
    expect(tft.rgb(10, 60)).toEqual({ r: 0, g: 0, b: 0 });
    // color565(0x12, 0x34, 0x56)
    expect(tft.pixel(5, 6)).toBe(((0x12 & 0xf8) << 8) | ((0x34 & 0xfc) << 3) | (0x56 >> 3));
    // setRotation(1) is landscape: its (0, 0) is the portrait top-right corner and its (319, 0)
    // the bottom-right, where it overwrites the white pixel drawn in portrait.
    expect(tft.rgb(239, 0)).toEqual({ r: 0, g: 255, b: 0 });
    expect(tft.rgb(239, 319)).toEqual({ r: 0, g: 0, b: 255 });
    // Rotation 2 is upside-down portrait (origin bottom-right), rotation 3 landscape with the
    // origin at the portrait bottom-left.
    expect(tft.rgb(238, 318)).toEqual({ r: 255, g: 255, b: 0 });
    expect(tft.rgb(1, 318)).toEqual({ r: 0, g: 255, b: 255 });
  });

  it("ignores bytes while CS is high", () => {
    const runner = runFixture("ili9341");
    const tft = new Ili9341(runner, { cs: "high", dc: "D9" });
    runner.setSPIDevice(tft.transfer);
    runner.runFor(3000);
    expect(tft.displayOn).toBe(false);
    expect(tft.framebuffer.every((p) => p === 0)).toBe(true);
  });
});

describe("NeoPixel 8x8 matrix (Adafruit_NeoPixel)", () => {
  it("decodes all 64 LEDs", () => {
    const runner = runFixture("neopixel_matrix");
    const matrix = new Ws2812Strip(runner, "D6", 64);
    runner.runFor(20);
    expect(matrix.pixels).toEqual(
      Array.from({ length: 64 }, (_, i) => ({ r: i, g: 255 - i, b: 2 * i })),
    );
  });
});

describe("KY-040 rotary encoder", () => {
  it("is read as clockwise and counter-clockwise steps by a sketch", () => {
    const runner = runFixture("rotary_encoder");
    const out = collectSerial(runner);
    const encoder = new RotaryEncoder(runner, "D2", "D3");
    runner.runFor(10);
    encoder.turn(3);
    runner.runFor(30);
    encoder.turn(-2);
    runner.runFor(30);
    expect(out().trim().split(/\r\n/)).toEqual(["1", "2", "3", "2", "1"]);
    expect(encoder.position).toBe(1);
  });
});

describe("attachModel", () => {
  it("bounds sizes taken from untrusted props", () => {
    const runner = runFixture("blink");
    const strip = attachModel(runner, "ws2812", { pins: {}, props: { pixels: 1e9 } });
    expect((strip?.device as { pixels: unknown[] }).pixels).toHaveLength(1024);
    const matrix = attachModel(runner, "ws2812", { pins: {}, props: { rows: -3, cols: 1e6 } });
    expect((matrix?.device as { pixels: unknown[] }).pixels).toHaveLength(32);
    const disp = attachModel(runner, "seven-segment-mux", { pins: {}, props: { digits: 1e9 } });
    expect((disp?.device as SevenSegmentMux).sample().brightness).toHaveLength(8);
  });

  it("a huge encoder turn costs no memory up front", () => {
    const runner = runFixture("blink");
    const encoder = new RotaryEncoder(runner, "D2", "D3");
    encoder.turn(1e12);
    encoder.turn(-1e12 + 2);
    runner.runFor(20);
    expect(encoder.position).toBe(2);
  });
});
