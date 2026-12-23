import { describe, expect, it } from "vitest";
import { checkCircuit } from "./checks";
import { modelBindings, resolveWithModels } from "./models";
import { MODULES, relayModuleOn } from "./parts/catalog";
import { circuit } from "./testing";

describe("modules drawn by IoTSprout", () => {
  it.each(MODULES)("$type has an iotsprout drawing of its own size", (def) => {
    expect(def.element).toBe(`iotsprout-${def.type}`);
    const markup = def.draw!();
    expect(markup).toMatch(new RegExp(`^<svg [^>]*width="${def.width}" height="${def.height}"`));
    // Every pin has its printed name in the drawing (a DIP chip names its legs in a <title>).
    for (const p of def.pins) expect(markup).toContain(`>${p.name}<`);
    expect(markup).not.toMatch(/<script|on[a-z]+=/i);
    // Live values the drawing reacts to are all declared, with their idle values.
    const keys = [...markup.matchAll(/data-(?:show|hide|rotate|text|opacity|fill)="([^"]+)"/g)].map(
      (m) => m[1],
    );
    for (const key of keys) expect(Object.keys(def.live ?? {})).toContain(key);
    // A part with a model or behaviors does something when run.
    expect(def.model !== undefined || def.behaviors.length > 0).toBe(true);
  });

  it("puts pins on the 10 px grid so they plug into breadboard holes", () => {
    for (const def of MODULES)
      for (const p of def.pins) {
        expect(p.x % 10, `${def.type}:${p.name}`).toBe(0);
        expect(p.y % 10, `${def.type}:${p.name}`).toBe(0);
      }
  });

  it("gives display modules a canvas the size of their panel", () => {
    const sizes: Record<string, [number, number]> = {
      "epaper-154": [200, 200],
      "epaper-213": [122, 250],
      "epaper-290": [128, 296],
      "epaper-213-bwr": [122, 250],
      "epaper-290-bwr": [128, 296],
      "epaper-420": [400, 300],
      "epaper-565": [600, 448],
      "epaper-750": [800, 480],
      "ssd1306-i2c": [128, 64],
      "max7219-matrix": [8, 8],
      "max7219-matrix-4": [32, 8],
    };
    for (const [type, [w, h]] of Object.entries(sizes)) {
      const def = MODULES.find((d) => d.type === type)!;
      expect(def.draw!()).toContain(`data-screen="" width="${w}" height="${h}"`);
    }
  });
});

describe("e-paper module keywords", () => {
  // Controllers per module: SSD1680 (2.13"/2.9" B/W/R), SSD1683 (Waveshare 4.2" V2),
  // UC8179 (7.5" V2), the ACeP driver (5.65" (F)). Palette search finds a module by its chip.
  it.each([
    ["epaper-213-bwr", "ssd1680"],
    ["epaper-290-bwr", "ssd1680"],
    ["epaper-420", "ssd1683"],
    ["epaper-565", "acep"],
    ["epaper-750", "uc8179"],
  ])("%s names its controller %s", (type, chip) => {
    const def = MODULES.find((d) => d.type === type)!;
    expect(def.keywords).toContain(chip);
  });
});

describe("relay modules (circuit model)", () => {
  // 5V → COM, NO → resistor → LED → GND: the LED lights while the relay is energized.
  const project = (type: string, trigger: "low" | "high", channel = 1) =>
    circuit(
      [
        { id: "rm", type, props: { trigger } },
        { id: "r1", type: "resistor", props: { resistance: 220 } },
        { id: "led1", type: "led" },
        { id: "r2", type: "resistor", props: { resistance: 220 } },
        { id: "led2", type: "led" },
      ],
      [
        "rm:VCC uno:5V",
        "rm:GND uno:GND.1",
        `rm:IN${channel} uno:7`,
        `rm:COM${channel} uno:5V`,
        `rm:NO${channel} r1:1`,
        "r1:2 led1:A",
        "led1:C uno:GND.2",
        `rm:NC${channel} r2:1`,
        "r2:2 led2:A",
        "led2:C uno:GND.3",
      ],
    );
  const lit = (p: ReturnType<typeof project>, d7: boolean | undefined) => {
    const outputs = d7 === undefined ? {} : { D7: d7 };
    const { resolution, project: settled } = resolveWithModels(p, { outputs });
    const rm = settled.parts.find((x) => x.id === "rm")!;
    return {
      no: !!resolution.parts.led1?.lit,
      nc: !!resolution.parts.led2?.lit,
      energized: relayModuleOn(rm, Number(p.wires[2]!.from.pin.slice(2))),
    };
  };

  it("an active-low module switches COM to NO while IN is LOW", () => {
    const p = project("relay-module-1", "low");
    expect(lit(p, false)).toEqual({ no: true, nc: false, energized: true });
    expect(lit(p, true)).toEqual({ no: false, nc: true, energized: false });
    // A floating IN (pin not an output) is off, as the module pulls it up.
    expect(lit(p, undefined)).toEqual({ no: false, nc: true, energized: false });
  });

  it("with the jumper on HIGH it switches while IN is HIGH", () => {
    const p = project("relay-module-1", "high");
    expect(lit(p, true)).toEqual({ no: true, nc: false, energized: true });
    expect(lit(p, false)).toEqual({ no: false, nc: true, energized: false });
  });

  it("the 2-channel module switches each channel from its own input", () => {
    const p = project("relay-module-2", "low", 2);
    expect(lit(p, false)).toEqual({ no: true, nc: false, energized: true });
    const settled = resolveWithModels(p, { outputs: { D7: false } }).project;
    expect(
      relayModuleOn(
        settled.parts.find((x) => x.id === "rm")!,
        1,
      ),
    ).toBe(false);
  });

  it("does not switch without VCC, and raises no circuit warnings", () => {
    const p = project("relay-module-1", "low");
    expect(checkCircuit(p, { outputs: { D7: false } })).toEqual([]);
    p.wires = p.wires.filter((w) => w.from.pin !== "VCC");
    expect(lit(p, false).energized).toBe(false);
  });
});

describe("module bindings", () => {
  it("traces each module's bus, control and supply pins to the board", () => {
    const p = circuit(
      [
        { id: "bmp", type: "bmp280" },
        { id: "drv", type: "a4988" },
        { id: "hb", type: "l293d" },
      ],
      [
        "bmp:SDA uno:A4",
        "bmp:SCL uno:A5",
        "bmp:SDO uno:5V",
        "drv:STEP uno:3",
        "drv:DIR uno:4",
        "drv:VMOT uno:VIN",
        "drv:VDD uno:5V",
        "hb:EN1 uno:9",
        "hb:VCC1 uno:5V",
        "hb:VCC2 uno:VIN",
        "hb:GND.1 uno:GND.1",
      ],
    );
    const b = Object.fromEntries(modelBindings(p).map((x) => [x.part, x]));
    expect(b.bmp!.pins).toMatchObject({ SDA: "A4", SCL: "A5", SDO: "high", CSB: undefined });
    expect(b.drv!.pins).toMatchObject({ STEP: "D3", DIR: "D4", VMOT: "high", VDD: "high" });
    expect(b.hb!.pins).toMatchObject({ EN1: "D9", VCC1: "high", VCC2: "high", "GND.1": "low" });
    expect(b.drv!.props).toEqual({ stepsPerRev: 200 });
  });
});

describe("motor bindings", () => {
  it("binds a DC motor's terminals to the driver outputs it is wired to", () => {
    const p = circuit(
      [
        { id: "drv", type: "l298n" },
        { id: "m", type: "dc-motor" },
        { id: "m2", type: "dc-motor" },
      ],
      [
        "drv:ENA uno:9",
        "drv:12V uno:VIN",
        "m:+ drv:OUT1",
        "m:- drv:OUT2",
        "m2:+ uno:7",
        "m2:- uno:GND.1",
      ],
    );
    const b = Object.fromEntries(modelBindings(p).map((x) => [x.part, x]));
    expect(b.m!.pins).toEqual({ "+": "drv:OUT1", "-": "drv:OUT2" });
    expect(b.m2!.pins).toEqual({ "+": "D7", "-": "low" });
    expect(b.drv!.pins).toMatchObject({ ENA: "D9", "12V": "high", OUT1: undefined });
    expect(b.drv!.props).toEqual({ enaJumper: true, enbJumper: true });
  });
});
