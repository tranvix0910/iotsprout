import { readFileSync } from "node:fs";
import { type Ds1307, type Ws2812Strip, attachModel, createEngine } from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { modelBindings } from "./models";
import { partDef } from "./parts";
import type { Project } from "./schema";
import { circuit } from "./testing";

// Device models on the RP2040 and ATtiny85 boards, the way the playground runs them: wiring →
// modelBindings (board header names → simulator pins) → createEngine's model runner → firmware.

const fixture = (path: string) =>
  readFileSync(new URL(`../../sim-core/test/fixtures/${path}`, import.meta.url));

function run(project: Project, path: string) {
  const engine = partDef(project.board).board!.engine as "rp2040" | "attiny85";
  const sim = path.endsWith(".bin")
    ? createEngine(engine, { bin: fixture(path).toString("base64") })
    : createEngine(engine, { hex: fixture(path).toString() });
  let serial = "";
  sim.onSerial((t) => (serial += t));
  const devices: Record<string, object> = {};
  for (const b of modelBindings(project)) {
    const instance = attachModel(sim.models, b.model, b);
    if (instance) devices[b.part] = instance.device;
  }
  return { sim, devices, lines: () => serial.split(/\r?\n/).slice(0, -1) };
}

describe("device models on the Raspberry Pi Pico", () => {
  it("traces the Pico's GP header pins to simulator pins", () => {
    const project = circuit(
      [{ id: "rtc", type: "ds1307" }],
      ["uno:GP4 rtc:SDA", "uno:GP5 rtc:SCL", "rtc:5V uno:VSYS", "rtc:GND uno:GND.3"],
      "pi-pico",
    );
    expect(modelBindings(project)[0]?.pins).toEqual({
      SDA: "D4",
      SCL: "D5",
      "5V": "high",
      GND: "low",
      SQW: undefined,
    });
  });

  it("a DS1307 on GP4/GP5 runs RTClib", () => {
    const project = circuit(
      [{ id: "rtc", type: "ds1307", props: { initTime: "2026-03-01T12:00:00" } }],
      ["uno:GP4 rtc:SDA", "uno:GP5 rtc:SCL"],
      "pi-pico",
    );
    const { sim, devices, lines } = run(project, "pico/ds1307.bin");
    sim.runFor(1500);
    expect(lines().slice(0, 2)).toEqual(["running", "2026-03-01 12:00:00 0"]);
    expect((devices.rtc as Ds1307).running).toBe(true);
  });

  it("a DHT22 on GP2 runs the DHT library", () => {
    const project = circuit(
      [{ id: "dht", type: "dht22", props: { temperature: 26, humidity: 61 } }],
      ["uno:GP2 dht:SDA"],
      "pi-pico",
    );
    const { sim, lines } = run(project, "pico/dht22.bin");
    sim.runFor(2500);
    expect(lines()).toContain("T=26.0 H=61.0");
  });
});

describe("device models on the Franzininho (ATtiny85)", () => {
  it("an HC-SR04 on PB3/PB4 measures its distance", () => {
    const project = circuit(
      [{ id: "sonar", type: "hc-sr04", props: { distance: 100 } }],
      ["uno:PB3 sonar:TRIG", "uno:PB4 sonar:ECHO", "sonar:VCC uno:VCC.1", "sonar:GND uno:GND.1"],
      "franzininho",
    );
    expect(modelBindings(project)[0]?.pins).toMatchObject({ TRIG: "D3", ECHO: "D4" });
    const { sim, lines } = run(project, "attiny85/hcsr04.hex");
    sim.runFor(300);
    expect(Math.abs(Number(lines().at(-1)) - 5831)).toBeLessThan(100); // 100 cm
  });

  it("a NeoPixel ring on PB2 shows what Adafruit_NeoPixel sends", () => {
    const project = circuit(
      [{ id: "ring", type: "led-ring", props: { pixels: 4 } }],
      ["uno:PB2 ring:DIN"],
      "franzininho",
    );
    const { sim, devices } = run(project, "attiny85/neopixel.hex");
    sim.runFor(20);
    expect((devices.ring as Ws2812Strip).pixels[3]).toEqual({ r: 0x12, g: 0x34, b: 0x56 });
  });
});
