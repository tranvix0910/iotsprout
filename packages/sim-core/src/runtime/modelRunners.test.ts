import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Ili9341 } from "../devices/ili9341";
import type { Ds1307 } from "../devices/ds1307";
import type { Ws2812Strip } from "../devices/ws2812";
import { attachModel } from "../devices/models";
import { createEngine, type Engine, type SimBoard } from "./engines";

// Device models on the RP2040 and ATtiny85 through createEngine's model runners. Fixtures are
// real compiler output (test/fixtures/pico for rp2040:rp2040:rpipico, attiny85 for ATTinyCore).

const file = (path: string) =>
  readFileSync(new URL(`../../test/fixtures/${path}`, import.meta.url));

function run(board: SimBoard, path: string) {
  const engine: Engine = path.endsWith(".bin")
    ? createEngine(board, { bin: file(path).toString("base64") })
    : createEngine(board, { hex: file(path).toString() });
  let serial = "";
  engine.onSerial((t) => (serial += t));
  // Complete lines only: at 9600 baud a line can still be on its way.
  return { engine, lines: () => serial.split(/\r?\n/).slice(0, -1) };
}

describe("device models on the RP2040 (Pico)", () => {
  it("a DHT22 on GP2 answers the DHT library", () => {
    const { engine, lines } = run("rp2040", "pico/dht22.bin");
    const dht = attachModel(engine.models, "dht22", {
      pins: { SDA: "D2" },
      props: { temperature: 21.5, humidity: 55 },
    });
    expect(dht?.drives).toEqual(["D2"]);
    engine.runFor(2500);
    expect(lines()).toContain("T=21.5 H=55.0");
    dht!.input!("temperature", -3);
    engine.runFor(2000);
    expect(lines().at(-1)).toBe("T=-3.0 H=55.0");
  });

  it("a DS1307 on Wire (GP4/GP5) is found by RTClib and keeps time", () => {
    const { engine, lines } = run("rp2040", "pico/ds1307.bin");
    const rtc = attachModel(engine.models, "ds1307", {
      pins: { SDA: "D4", SCL: "D5" },
      props: { initTime: "2026-03-01T12:00:00" },
    });
    engine.runFor(1500);
    expect(lines().slice(0, 4)).toEqual([
      "running",
      "2026-03-01 12:00:00 0",
      "42",
      "2026-12-31 23:59:59 4",
    ]);
    expect((rtc!.device as Ds1307).running).toBe(true);
  });

  it("a DS1307 off the I2C pins is not found", () => {
    const { engine, lines } = run("rp2040", "pico/ds1307.bin");
    attachModel(engine.models, "ds1307", { pins: { SDA: "D2", SCL: "D3" }, props: {} });
    engine.runFor(300);
    expect(lines()).toEqual(["no rtc"]);
  });

  it("an ILI9341 on SPI0 (GP18/GP19) draws what Adafruit_ILI9341 sends", () => {
    const { engine, lines } = run("rp2040", "pico/ili9341.bin");
    const tft = attachModel(engine.models, "ili9341", {
      pins: { CS: "D17", "D/C": "D20", RST: "D21", MOSI: "D19", SCK: "D18" },
      props: {},
    })!.device as Ili9341;
    engine.runFor(1500);
    expect(lines()).toEqual(["ok"]);
    expect(tft.rgb(10, 20)).toEqual({ r: 255, g: 0, b: 0 });
    expect(tft.rgb(5, 5)).toEqual({ r: 0, g: 0, b: 0 });
  });

  it("a NeoPixel strip on GP2 shows the colours Adafruit_NeoPixel sends through PIO", () => {
    const { engine } = run("rp2040", "pico/neopixel.bin");
    const strip = attachModel(engine.models, "ws2812", {
      pins: { DIN: "D2" },
      props: { pixels: 4 },
    })!.device as Ws2812Strip;
    engine.runFor(15);
    expect(strip.pixels).toEqual([
      { r: 255, g: 0, b: 0 },
      { r: 0, g: 255, b: 0 },
      { r: 0, g: 0, b: 255 },
      { r: 0x12, g: 0x34, b: 0x56 },
    ]);
    engine.runFor(30);
    expect(strip.pixels[0]).toEqual({ r: 1, g: 2, b: 3 });
  });

  it("clock events fire in order on the chip's clock and can be moved or cleared", () => {
    const { engine } = run("rp2040", "pico/blink.bin");
    const { cpu } = engine.models;
    const seen: string[] = [];
    const a = () => seen.push(`a@${Math.round(engine.millis)}`);
    const b = () => seen.push("b");
    cpu.addClockEvent(a, 16_000 * 30); // 30 ms at 16 MHz
    cpu.addClockEvent(b, 16_000 * 10);
    expect(cpu.updateClockEvent(a, 16_000 * 20)).toBe(true);
    expect(cpu.clearClockEvent(b)).toBe(true);
    expect(cpu.clearClockEvent(b)).toBe(false);
    engine.runFor(50);
    expect(seen).toEqual(["a@20"]);
  });
});

describe("device models on the ATtiny85 (Franzininho)", () => {
  it("an HC-SR04 on PB3/PB4 gives the echo for its distance", () => {
    const { engine, lines } = run("attiny85", "attiny85/hcsr04.hex");
    const sonar = attachModel(engine.models, "hc-sr04", {
      pins: { TRIG: "D3", ECHO: "D4" },
      props: { distance: 50 },
    });
    engine.runFor(300);
    const us = Number(lines().at(-1));
    expect(us).toBeGreaterThan(2800);
    expect(us).toBeLessThan(3100); // 50 cm ≈ 2915 µs
    sonar!.input!("distance", 200);
    engine.runFor(300);
    expect(Math.abs(Number(lines().at(-1)) - 11662)).toBeLessThan(150);
  });

  it("a NeoPixel strip on PB2 shows the colours Adafruit_NeoPixel sends", () => {
    const { engine } = run("attiny85", "attiny85/neopixel.hex");
    const strip = attachModel(engine.models, "ws2812", {
      pins: { DIN: "D2" },
      props: { pixels: 4 },
    })!.device as Ws2812Strip;
    engine.runFor(20);
    expect(strip.pixels).toEqual([
      { r: 255, g: 0, b: 0 },
      { r: 0, g: 255, b: 0 },
      { r: 0, g: 0, b: 255 },
      { r: 0x12, g: 0x34, b: 0x56 },
    ]);
  });

  it("bus devices attach but stay off the bus, and analog models read on PB2–PB5 only", () => {
    const { engine } = run("attiny85", "attiny85/blink.hex");
    expect(attachModel(engine.models, "ds1307", { pins: {}, props: {} })).toBeDefined();
    expect(engine.models.adcChannel("D2")).toBe(1);
    expect(engine.models.adcChannel("D0")).toBeUndefined();
    expect(() => engine.models.setAnalog("D3", () => 2.5)).not.toThrow();
  });
});
