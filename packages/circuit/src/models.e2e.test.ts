import { readFileSync } from "node:fs";
import {
  AvrRunner,
  type Ili9341,
  type Lcd2004I2c,
  type LcdParallel,
  type RotaryEncoder,
  type SevenSegmentMux,
  type Ws2812Strip,
  DEVICE_MODELS,
  attachModel,
  loadHex,
} from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { CIRCUIT_MODELS, modelBindings } from "./models";
import { PARTS } from "./parts";
import type { Project } from "./schema";
import { circuit } from "./testing";

// Catalog parts run by sim-core device models: wiring → modelBindings → attachModel → firmware.

const fixture = (name: string) =>
  new AvrRunner(
    loadHex(
      readFileSync(new URL(`../../sim-core/test/fixtures/${name}.hex`, import.meta.url), "utf8"),
    ),
  );

function attach<T>(runner: AvrRunner, project: Project, id: string): T {
  const binding = modelBindings(project).find((b) => b.part === id);
  if (!binding) throw new Error(`no binding for ${id}`);
  const instance = attachModel(runner, binding.model, binding);
  if (!instance) throw new Error(`no model ${binding.model}`);
  return instance.device as T;
}

describe("modelBindings", () => {
  it("traces part pins through resistors, wins board pins over supplies, maps GND/5V", () => {
    const project = circuit(
      [
        { id: "r", type: "resistor" },
        { id: "pull", type: "resistor" },
        { id: "enc", type: "rotary-encoder" },
      ],
      [
        "uno:2 r:1",
        "r:2 enc:CLK",
        "enc:DT uno:3",
        "uno:3 pull:1",
        "pull:2 uno:5V",
        "enc:VCC uno:5V",
        "enc:GND uno:GND.2",
      ],
    );
    const [b] = modelBindings(project);
    expect(b?.model).toBe("rotary-encoder");
    expect(b?.pins).toEqual({ CLK: "D2", DT: "D3", SW: undefined, VCC: "high", GND: "low" });
    expect(b?.props).toEqual({ pressed: false });
  });

  it("every catalog model named by this batch is known to sim-core", () => {
    const runner = fixture("blink");
    for (const type of [
      "7segment-4",
      "7segment-4-cc",
      "lcd1602",
      "lcd2004",
      "lcd2004-i2c",
      "ili9341",
      "neopixel-matrix",
      "led-ring",
      "rotary-encoder",
    ]) {
      const def = PARTS[type];
      expect(def?.model, type).toBeDefined();
      const binding = { pins: {}, props: def?.defaults ?? {} };
      expect(attachModel(runner, def!.model!, binding), type).toBeDefined();
    }
  });
});

describe("catalog device models with real firmware", () => {
  const sevenSegWiring = (type: string) =>
    circuit(
      [
        { id: "disp", type },
        ...["A", "B", "C", "D", "E", "F", "G", "DP"].map((s) => ({
          id: `r${s}`,
          type: "resistor",
        })),
      ],
      [
        ...["A", "B", "C", "D", "E", "F", "G", "DP"].flatMap((s, i) => [
          `uno:${i + 2} r${s}:1`,
          `r${s}:2 disp:${s}`,
        ]),
        "uno:10 disp:DIG1",
        "uno:11 disp:DIG2",
        "uno:12 disp:DIG3",
        "uno:13 disp:DIG4",
      ],
    );

  it("4-digit 7-segment (common cathode) shows 12.34 from SevSeg", () => {
    const runner = fixture("sevseg_cc");
    const disp = attach<SevenSegmentMux>(runner, sevenSegWiring("7segment-4-cc"), "disp");
    runner.runFor(50);
    disp.sample();
    runner.runFor(100);
    expect(disp.digits().digits).toEqual([0x06, 0x5b | 0x80, 0x4f, 0x66]);
  });

  it("4-digit 7-segment (common anode) shows Ab-8 from SevSeg", () => {
    const runner = fixture("sevseg_ca");
    const disp = attach<SevenSegmentMux>(runner, sevenSegWiring("7segment-4"), "disp");
    runner.runFor(50);
    disp.sample();
    runner.runFor(100);
    expect(disp.digits().digits).toEqual([0x77, 0x7c, 0x40, 0x7f]);
  });

  it("LCD 16x2 (parallel, 4-bit) from LiquidCrystal", () => {
    const runner = fixture("lcd_parallel");
    const project = circuit(
      [{ id: "lcd", type: "lcd1602" }],
      [
        "uno:12 lcd:RS",
        "uno:11 lcd:E",
        "lcd:RW uno:GND.1",
        "uno:5 lcd:D4",
        "uno:4 lcd:D5",
        "uno:3 lcd:D6",
        "uno:2 lcd:D7",
      ],
    );
    const lcd = attach<LcdParallel>(runner, project, "lcd");
    runner.runFor(200);
    expect(lcd.text()).toEqual(["Parallel LCD    ", "  4-bit mode    "]);
  });

  it("LCD 20x4 (parallel, 8-bit) from LiquidCrystal", () => {
    const runner = fixture("lcd2004_parallel");
    const project = circuit(
      [{ id: "lcd", type: "lcd2004" }],
      [
        "uno:12 lcd:RS",
        "uno:11 lcd:E",
        ...[0, 1, 2, 3, 4, 5, 6, 7].map((d) => `uno:${d + 2} lcd:D${d}`),
      ],
    );
    const lcd = attach<LcdParallel>(runner, project, "lcd");
    runner.runFor(200);
    expect(lcd.text()[3]).toBe("   Row 3 of a 20x4 !");
  });

  it("LCD 20x4 (I2C) from LiquidCrystal_I2C", () => {
    const runner = fixture("lcd2004_i2c");
    const project = circuit(
      [{ id: "lcd", type: "lcd2004-i2c" }],
      ["uno:A4 lcd:SDA", "uno:A5 lcd:SCL", "lcd:VCC uno:5V", "lcd:GND uno:GND.1"],
    );
    const lcd = attach<Lcd2004I2c>(runner, project, "lcd");
    runner.runFor(1300);
    expect(lcd.text()[2]).toBe("Third line          ");
  });

  it("ILI9341 from Adafruit_ILI9341, only when wired to the SPI pins", () => {
    const wiring = (sck: number) =>
      circuit(
        [{ id: "tft", type: "ili9341" }],
        [
          "uno:10 tft:CS",
          "uno:9 tft:D/C",
          "uno:8 tft:RST",
          "uno:11 tft:MOSI",
          `uno:${sck} tft:SCK`,
        ],
      );
    let runner = fixture("ili9341");
    let tft = attach<Ili9341>(runner, wiring(13), "tft");
    runner.runFor(3000);
    expect(tft.rgb(10, 20)).toEqual({ r: 255, g: 0, b: 0 });
    runner = fixture("ili9341");
    tft = attach<Ili9341>(runner, wiring(12), "tft");
    runner.runFor(3000);
    expect(tft.displayOn).toBe(false);
  });

  it("NeoPixel 8x8 matrix from Adafruit_NeoPixel", () => {
    const runner = fixture("neopixel_matrix");
    const project = circuit([{ id: "m", type: "neopixel-matrix" }], ["uno:6 m:DIN"]);
    const m = attach<Ws2812Strip>(runner, project, "m");
    runner.runFor(20);
    expect(m.pixels).toHaveLength(64);
    expect(m.pixels[63]).toEqual({ r: 63, g: 192, b: 126 });
  });

  it("KY-040 rotary encoder turns are counted by the sketch, and SW presses read LOW", () => {
    const runner = fixture("rotary_encoder");
    let serial = "";
    runner.onSerial((t) => (serial += t));
    const project = circuit(
      [{ id: "enc", type: "rotary-encoder" }],
      ["uno:2 enc:CLK", "uno:3 enc:DT", "uno:4 enc:SW", "enc:GND uno:GND.1"],
    );
    const enc = attach<RotaryEncoder>(runner, project, "enc");
    runner.runFor(10);
    enc.turn(-2);
    runner.runFor(30);
    // SW is a link to GND in the part definition; the resolver drives it, here set directly.
    runner.setPin("D4", false);
    runner.runFor(5);
    expect(serial.trim().split(/\r\n/)).toEqual(["-1", "-2", "pressed"]);
  });
});

describe("model names", () => {
  it("every part's model is a sim-core device model, a circuit model or a board engine", () => {
    const runner = fixture("blink");
    for (const def of Object.values(PARTS)) {
      if (!def.model || def.board) continue;
      const known = def.model in DEVICE_MODELS || def.model in CIRCUIT_MODELS;
      expect(known, `${def.type} → ${def.model}`).toBe(true);
      if (def.model in DEVICE_MODELS)
        expect(
          attachModel(runner, def.model, { pins: {}, props: def.defaults ?? {} }),
        ).toBeDefined();
    }
  });
});
