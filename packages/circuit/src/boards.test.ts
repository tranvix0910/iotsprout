import { describe, expect, it } from "vitest";
import { checkCircuit } from "./checks";
import { buildNetlist, pinKey } from "./netlist";
import { SIM_BOARDS } from "@iotsprout/sim-core";
import { BOARD_IDS, PARTS, boardOf, partDef } from "./parts";
import { resolve } from "./resolve";
import { parseProject, serializeProject } from "./schema";
import { circuit } from "./testing";

const same = (p: ReturnType<typeof circuit>, a: string, b: string) => {
  const n = buildNetlist(p);
  const key = (s: string) => pinKey({ part: s.split(":")[0]!, pin: s.split(":")[1]! });
  return n.netOf.get(key(a)) === n.netOf.get(key(b));
};

describe("board parts", () => {
  it("marks exactly the selectable boards as boards, each matching Project.board", () => {
    const boards = Object.values(PARTS).filter((d) => d.board);
    expect(boards.map((d) => d.type).sort()).toEqual([...BOARD_IDS].sort());
    for (const d of boards) {
      expect(d.board?.id).toBe(d.type);
      // Every board runs in the browser worker, except ESP32 boards (esp32-sim service).
      if (d.board!.engine === "esp32") expect(d.board!.fqbn).toMatch(/^esp32:esp32:/);
      else expect(SIM_BOARDS).toContain(d.board!.engine);
    }
    expect(boardOf("led")).toBeUndefined();
  });

  it.each(BOARD_IDS)(
    "%s: internal links name real pins and every header maps to a distinct sim pin",
    (type) => {
      const def = partDef(type);
      const names = new Set(def.pins.map((p) => p.name));
      for (const group of def.board!.internal)
        for (const pin of group) expect(names).toContain(pin);
      // Duplicate headers (ICSP, SCL/SDA) are linked internally, so count sim pins per net.
      const sims = def.pins.map((p) => def.board!.simPin(p.name)).filter(Boolean);
      const linked = def.board!.internal.flat().filter((p) => def.board!.simPin(p)).length;
      const groups = def.board!.internal.filter((g) => g.some((p) => def.board!.simPin(p))).length;
      expect(new Set(sims).size).toBe(sims.length - (linked - groups));
    },
  );

  it("Nano: 14 digital pins, 8 analog, power pins supply", () => {
    const nano = partDef("arduino-nano").board!;
    expect(nano.fqbn).toBe("arduino:avr:nano");
    expect(nano.simPin("13")).toBe("D13");
    expect(nano.simPin("13.2")).toBeUndefined(); // ICSP copy: reached through its internal link
    expect(nano.simPin("A7")).toBe("A7");
    expect(nano.simPin("A8")).toBeUndefined();
    expect(nano.simPin("14")).toBeUndefined();
    expect(nano.supply("5V.2")).toBe(5);
    expect(nano.supply("3.3V")).toBe(3.3);
    expect(partDef("arduino-nano").pins.find((p) => p.name === "A6")).toEqual({
      name: "A6",
      kind: "analog",
      x: 106.1,
      y: 62.4,
    });
  });

  it("Mega: 54 digital pins, 16 analog, SDA/SCL headers linked to 20/21", () => {
    const mega = partDef("arduino-mega").board!;
    expect(mega.fqbn).toBe("arduino:avr:mega");
    expect(mega.simPin("53")).toBe("D53");
    expect(mega.simPin("54")).toBeUndefined();
    expect(mega.simPin("053")).toBeUndefined();
    expect(mega.simPin("A15")).toBe("A15");
    expect(mega.simPin("SDA")).toBeUndefined();
    const p = circuit([], [], "arduino-mega");
    expect(same(p, "uno:SDA", "uno:20")).toBe(true);
    expect(same(p, "uno:GND.1", "uno:GND.5")).toBe(true);
    expect(same(p, "uno:5V", "uno:5V.2")).toBe(true);
    expect(partDef("arduino-mega").pins.find((p) => p.name === "52")).toMatchObject({
      x: 361,
      y: 161.5,
    });
  });

  it("ESP32 DevKit: silkscreen names map to GPIO n, named Dn for the simulator", () => {
    const esp = partDef("esp32-devkit-v1").board!;
    expect(esp.engine).toBe("esp32");
    expect(esp.simPin("D2")).toBe("D2");
    expect(esp.simPin("TX0")).toBe("D1");
    expect(esp.simPin("RX2")).toBe("D16");
    expect(esp.simPin("VP")).toBe("D36");
    expect(esp.simPin("EN")).toBeUndefined();
    expect(esp.supply("3V3")).toBe(3.3);
    expect(esp.supply("VIN")).toBe(5);
  });

  it("Pico and Pico W: the datasheet header, GPn as Dn, GP26–28 as A0–A2", () => {
    for (const [type, engine, fqbn] of [
      ["pi-pico", "rp2040", "rp2040:rp2040:rpipico"],
      ["pi-pico-w", "picow", "rp2040:rp2040:rpipicow"],
    ] as const) {
      const def = partDef(type);
      const b = def.board!;
      expect(b.engine).toBe(engine);
      expect(b.fqbn).toBe(fqbn);
      expect(def.pins).toHaveLength(40);
      expect(def.pins[0]).toMatchObject({ name: "GP0", x: 0 }); // pin 1, top left
      expect(def.pins[39]).toMatchObject({ name: "GP16", x: def.width }); // pin 21
      expect(b.simPin("GP15")).toBe("D15");
      expect(b.simPin("GP26")).toBe("A0");
      expect(b.simPin("GP28")).toBe("A2");
      expect(b.simPin("RUN")).toBeUndefined();
      expect(b.supply("3V3")).toBe(3.3);
      expect(b.supply("VBUS")).toBe(5);
      expect(b.internal[0]).toHaveLength(8); // every GND
    }
  });

  it("Leonardo: the Uno's headers on the 32U4 engine", () => {
    const leo = partDef("arduino-leonardo").board!;
    expect(leo.engine).toBe("leonardo");
    expect(leo.fqbn).toBe("arduino:avr:leonardo");
    expect(leo.simPin("13")).toBe("D13");
    expect(leo.simPin("A5")).toBe("A5");
  });

  it("Nano RP2040 Connect and Franzininho map their headers to the chip's pins", () => {
    const nano = partDef("nano-rp2040-connect").board!;
    expect(nano.engine).toBe("nanoconnect");
    expect(nano.simPin("D13")).toBe("D6"); // GPIO 6
    expect(nano.simPin("A0")).toBe("A0"); // GPIO 26
    expect(nano.simPin("A6")).toBeUndefined(); // on the WiFi module
    const tiny = partDef("franzininho").board!;
    expect(tiny.simPin("PB1")).toBe("D1");
    expect(tiny.supply("VCC.2")).toBe(5);
  });

  it("Micro: Arduino's pinout, 0–17 and A0–A5 on the 32U4 engine, LED on D13", () => {
    const def = partDef("arduino-micro");
    const b = def.board!;
    expect([b.engine, b.fqbn]).toEqual(["micro", "arduino:avr:micro"]);
    expect(def.pins).toHaveLength(34);
    expect(def.pins[0]).toMatchObject({ name: "13", x: 10 }); // top left, by the USB port
    expect(def.pins.at(-1)).toMatchObject({ name: "16", x: def.width - 10 }); // MOSI
    expect(b.simPin("17")).toBe("D17");
    expect(b.simPin("18")).toBeUndefined();
    expect(b.simPin("A5")).toBe("A5");
    expect(b.simPin("NC.1")).toBeUndefined();
    expect(b.supply("3.3V")).toBe(3.3);
    const p = circuit([], [], "arduino-micro");
    expect(same(p, "uno:GND.1", "uno:GND.2")).toBe(true);
  });

  it("Pro Mini: SparkFun's header, FTDI copies of 0/1 and VCC, A4–A7 inboard", () => {
    const def = partDef("arduino-pro-mini");
    const b = def.board!;
    expect([b.engine, b.fqbn]).toEqual(["promini", "arduino:avr:pro:cpu=16MHzatmega328"]);
    expect(b.simPin("13")).toBe("D13");
    expect(b.simPin("A7")).toBe("A7");
    expect(b.simPin("0.2")).toBeUndefined();
    expect(b.supply("VCC.2")).toBe(5);
    const p = circuit([], [], "arduino-pro-mini");
    expect(same(p, "uno:1", "uno:1.2")).toBe(true);
    expect(same(p, "uno:GND.4", "uno:GND.1")).toBe(true); // CTS is tied to GND
  });

  it.each([
    ["esp32-s3-devkitc-1", "esp32:esp32:esp32s3", 44, ["TX", 43], ["48", 48], "49"],
    ["esp32-c3-devkitm-1", "esp32:esp32:esp32c3", 30, ["TX", 21], ["8", 8], "22"],
  ] as const)(
    "%s: Espressif's J1/J3 headers, GPIO names as Dn",
    (type, fqbn, n, uart, led, bad) => {
      const def = partDef(type);
      const b = def.board!;
      expect([b.engine, b.fqbn]).toEqual(["esp32", fqbn]);
      expect(def.pins).toHaveLength(n);
      expect(b.simPin(uart[0])).toBe(`D${uart[1]}`);
      expect(b.simPin(led[0])).toBe(`D${led[1]}`);
      expect(b.simPin(bad)).toBeUndefined();
      expect(b.simPin("04")).toBeUndefined();
      expect(b.simPin("RST")).toBeUndefined();
      expect(b.supply("3V3.2")).toBe(3.3);
      expect(b.supply("5V")).toBe(5);
    },
  );

  it("drawn boards put every pin on the 10 px grid and its pad in the drawing", () => {
    for (const type of [
      "arduino-micro",
      "arduino-pro-mini",
      "esp32-s3-devkitc-1",
      "esp32-c3-devkitm-1",
    ]) {
      const def = partDef(type);
      const markup = def.draw!();
      expect(markup).toMatch(new RegExp(`^<svg [^>]*width="${def.width}" height="${def.height}"`));
      expect(markup).toContain('id="led"');
      for (const p of def.pins) {
        expect(markup).toContain(`data-pad="${p.name}" x="${p.x - 3}" y="${p.y - 3}"`);
        // Header pins plug into breadboard holes; the Pro Mini's FTDI and A4–A7 pads do not.
        if (!(type === "arduino-pro-mini" && p.x > 10 && p.x < def.width - 10))
          expect([p.x % 10, p.y % 10], `${type}:${p.name}`).toEqual([0, 0]);
      }
    }
  });

  it("an ESP32 divider resolves on the circuit's 5 V scale (the engine scales it to 3.3 V)", () => {
    const p = circuit(
      [{ id: "pot", type: "potentiometer", props: { value: 1023 / 2 } }],
      ["pot:VCC uno:3V3", "pot:GND uno:GND.1", "pot:SIG uno:D34"],
      "esp32-devkit-v1",
    );
    expect(resolve(p, { outputs: {} }).analog.D34).toBeCloseTo(2.5, 2);
  });

  it("projects round-trip with the new board names", () => {
    for (const board of ["arduino-nano", "arduino-mega"] as const) {
      const p = circuit([{ id: "led1", type: "led" }], [], board);
      expect(parseProject(serializeProject(p))).toEqual(p);
    }
    expect(() =>
      parseProject(JSON.stringify({ ...circuit([], []), board: "arduino-due" })),
    ).toThrow();
  });
});

describe("resolve and checks on other boards", () => {
  it("Nano: D13 → resistor → LED → GND lights the LED", () => {
    const p = circuit(
      [
        { id: "r1", type: "resistor" },
        { id: "led1", type: "led" },
      ],
      ["uno:13 r1:1", "r1:2 led1:A", "led1:C uno:GND.2"],
      "arduino-nano",
    );
    expect(resolve(p, { outputs: { D13: true } }).parts.led1?.lit).toBe(true);
    expect(resolve(p, { outputs: { D13: false } }).parts.led1?.lit).toBe(false);
    expect(checkCircuit(p, { outputs: { D13: true } })).toEqual([]);
  });

  it("Nano: an LED on the ICSP copy of 13 follows D13", () => {
    const p = circuit(
      [
        { id: "r1", type: "resistor" },
        { id: "led1", type: "led" },
      ],
      ["uno:13.2 r1:1", "r1:2 led1:A", "led1:C uno:GND.3"],
      "arduino-nano",
    );
    expect(resolve(p, { outputs: { D13: true } }).parts.led1?.lit).toBe(true);
  });

  it("Mega: a button on D40 to GND reads LOW; a pot on A12 gives a voltage", () => {
    const p = circuit(
      [
        { id: "btn", type: "pushbutton", props: { pressed: true } },
        { id: "pot", type: "potentiometer", props: { value: 512 } },
      ],
      [
        "uno:40 btn:1.l",
        "btn:2.r uno:GND.4",
        "pot:VCC uno:5V.1",
        "pot:GND uno:GND.2",
        "pot:SIG uno:A12",
      ],
      "arduino-mega",
    );
    const res = resolve(p, { outputs: {}, pullups: ["D40"] });
    expect(res.inputs.D40).toBe(false);
    expect(res.analog.A12).toBeCloseTo(2.5, 1);
  });

  it("Mega: warns about an LED with no resistor and about shorts", () => {
    const p = circuit(
      [{ id: "led1", type: "led" }],
      ["uno:30 led1:A", "led1:C uno:GND.5"],
      "arduino-mega",
    );
    expect(checkCircuit(p, { outputs: { D30: true } }).map((w) => w.code)).toContain(
      "led-no-resistor",
    );
    const short = circuit([], ["uno:5V.2 uno:GND.4"], "arduino-mega");
    expect(checkCircuit(short).map((w) => w.code)).toContain("short-circuit");
  });
});
