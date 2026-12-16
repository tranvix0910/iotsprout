import { readFileSync } from "node:fs";
import {
  AvrRunner,
  BOARD_MODELS,
  type Ds1307,
  type Ili9341,
  type IrRemote,
  type MicroSd,
  type SevenSegmentMux,
  attachModel,
  loadHex,
} from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { modelBindings } from "./models";
import { PARTS } from "./parts";
import type { Project } from "./schema";
import { circuit } from "./testing";

// Batch 1 catalog parts: wiring → modelBindings → attachModel → real firmware.

const fixture = (name: string) =>
  new AvrRunner(
    loadHex(
      readFileSync(new URL(`../../sim-core/test/fixtures/${name}.hex`, import.meta.url), "utf8"),
    ),
  );

function attachAll(runner: AvrRunner, project: Project): Record<string, object> {
  const out: Record<string, object> = {};
  for (const b of modelBindings(project)) {
    const instance = attachModel(runner, b.model, b);
    if (instance) out[b.part] = instance.device;
  }
  return out;
}

const lines = (s: string) => s.trim().split(/\r?\n/);

describe("batch 1 models through the circuit glue", () => {
  it("IR remote key presses reach the sketch through a wired IR receiver", () => {
    const runner = fixture("ir_receiver");
    let serial = "";
    runner.onSerial((t) => (serial += t));
    const project = circuit(
      [
        { id: "ir", type: "ir-receiver" },
        { id: "remote", type: "ir-remote" },
      ],
      ["uno:2 ir:DAT", "ir:VCC uno:5V", "ir:GND uno:GND.1"],
    );
    const devices = attachAll(runner, project);
    const remote = devices.remote as IrRemote;
    runner.runFor(200);
    remote.press(0x68); // "0" on the 21-key remote
    remote.release();
    runner.runFor(150);
    expect(lines(serial)).toEqual(["ready", "NEC 0 68"]);
  });

  it("DS1307 answers on A4/A5 with its initTime, and drives SQW on D2", () => {
    const runner = fixture("ds1307");
    let serial = "";
    runner.onSerial((t) => (serial += t));
    const project = circuit(
      [{ id: "rtc", type: "ds1307", props: { initTime: "2026-03-01T12:00:00" } }],
      ["uno:A4 rtc:SDA", "uno:A5 rtc:SCL", "uno:2 rtc:SQW", "rtc:5V uno:5V", "rtc:GND uno:GND.1"],
    );
    const rtc = attachAll(runner, project).rtc as Ds1307;
    runner.runFor(100);
    expect(lines(serial).slice(0, 2)).toEqual(["running", "2026-03-01 12:00:00 0"]);
    expect(rtc.running).toBe(true);
  });

  it("a DS1307 not on A4/A5 is not found", () => {
    const runner = fixture("ds1307");
    let serial = "";
    runner.onSerial((t) => (serial += t));
    const project = circuit([{ id: "rtc", type: "ds1307" }], ["uno:2 rtc:SDA", "uno:3 rtc:SCL"]);
    attachAll(runner, project);
    runner.runFor(100);
    expect(lines(serial)).toEqual(["no rtc"]);
  });

  it("microSD on the SPI pins mounts and reads a file", () => {
    const runner = fixture("microsd");
    let serial = "";
    runner.onSerial((t) => (serial += t));
    const project = circuit(
      [{ id: "sd", type: "microsd-card" }],
      ["uno:10 sd:CS", "uno:11 sd:DI", "uno:12 sd:DO", "uno:13 sd:SCK", "sd:VCC uno:5V"],
    );
    const sd = attachAll(runner, project).sd as MicroSd;
    sd.image.writeFile("HELLO.TXT", "hi\n");
    runner.runFor(500);
    expect(lines(serial).slice(0, 2)).toEqual(["16", "hi"]);
    expect(sd.image.readText("LOG.TXT")).toBe("written by the sketch\r\n");
  });

  it("microSD and ILI9341 share the SPI bus, each selected by its own CS", () => {
    const runner = fixture("ili9341");
    const project = circuit(
      [
        { id: "tft", type: "ili9341" },
        { id: "sd", type: "microsd-card" },
      ],
      [
        "uno:10 tft:CS",
        "uno:9 tft:D/C",
        "uno:8 tft:RST",
        "uno:11 tft:MOSI",
        "uno:13 tft:SCK",
        "uno:4 sd:CS",
        "uno:11 sd:DI",
        "uno:12 sd:DO",
        "uno:13 sd:SCK",
      ],
    );
    const devices = attachAll(runner, project);
    runner.runFor(3000);
    expect((devices.tft as Ili9341).rgb(10, 20)).toEqual({ r: 255, g: 0, b: 0 });
    // D4 is never driven by this sketch, so the card stayed deselected.
    expect((devices.sd as MicroSd).commands).toEqual([]);
  });

  it("4-digit 7-segment (7segment-4) reads SevSeg's multiplexed digits", () => {
    const runner = fixture("sevseg_ca");
    const segs = ["A", "B", "C", "D", "E", "F", "G", "DP"];
    const project = circuit(
      [{ id: "d", type: "7segment-4" }, ...segs.map((s) => ({ id: `r${s}`, type: "resistor" }))],
      [
        ...segs.flatMap((s, i) => [`uno:${i + 2} r${s}:1`, `r${s}:2 d:${s}`]),
        "uno:10 d:DIG1",
        "uno:11 d:DIG2",
        "uno:12 d:DIG3",
        "uno:13 d:DIG4",
      ],
    );
    const d = attachAll(runner, project).d as SevenSegmentMux;
    runner.runFor(50);
    d.sample();
    runner.runFor(100);
    expect(d.digits().digits).toEqual([0x77, 0x7c, 0x40, 0x7f]); // "Ab-8"
  });

  it("every device model named by this batch's parts is known to sim-core", () => {
    const runner = fixture("blink");
    for (const type of ["ir-receiver", "ir-remote", "ds1307", "microsd-card", "7segment-4"]) {
      const def = PARTS[type]!;
      const binding = { pins: {}, props: def.defaults ?? {} };
      expect(attachModel(runner, def.model!, binding), type).toBeDefined();
    }
  });

  it("the Franzininho board model runs its sketch on the part's PB pins", () => {
    const board = BOARD_MODELS[PARTS["franzininho"]!.board!.sim as keyof typeof BOARD_MODELS];
    const hex = readFileSync(
      new URL("../../sim-core/test/fixtures/attiny85/tiny_io.hex", import.meta.url),
      "utf8",
    );
    const tiny = board.create(hex);
    tiny.runFor(300);
    // Every PB pin the part exposes is one the runner knows.
    for (const pin of PARTS["franzininho"]!.pins.filter((p) => p.name.startsWith("PB")))
      expect(() => tiny.readPin(pin.name as "PB0")).not.toThrow();
    expect(tiny.readPin("PB1")).toBe(true); // 250–500 ms: the blink is in its HIGH half
    expect(board.fqbn).toMatch(/^ATTinyCore:avr:attinyx5:/);
  });
});
