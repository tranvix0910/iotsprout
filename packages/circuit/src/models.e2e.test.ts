import { readFileSync } from "node:fs";
import {
  AvrRunner,
  DEVICE_MODELS,
  loadHex,
  pinOf,
  type ArduinoPin,
  type BiaxialStepper,
  type GasSensor,
  type PirSensor,
  type RotaryDialer,
  type StepperMotor,
  type Ws2812Strip,
} from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { CIRCUIT_MODELS, modelBindings, resolveWithModels } from "./models";
import { PARTS } from "./parts";
import type { BoardState } from "./resolve";
import { circuit } from "./testing";

const fixture = (name: string) =>
  new AvrRunner(
    loadHex(
      readFileSync(new URL(`../../sim-core/test/fixtures/${name}.hex`, import.meta.url), "utf8"),
    ),
  );

/** What the simulator glue does: find each modelled part's model by name and attach it. */
function attach(runner: AvrRunner, project: ReturnType<typeof circuit>) {
  const devices: Record<string, unknown> = {};
  for (const b of modelBindings(project)) {
    const factory = DEVICE_MODELS[b.model];
    if (factory)
      devices[b.part.id] = factory(runner, b.pins as Record<string, ArduinoPin>, b.props);
  }
  return devices;
}

const serial = (runner: AvrRunner) => {
  let out = "";
  runner.onSerial((t) => (out += t));
  return () => out;
};

describe("device models found by the part's model name", () => {
  it("binds pins through wires and fills props from the part's defaults", () => {
    const project = circuit(
      [{ id: "pir", type: "pir-motion-sensor", props: { delayTime: 2 } }],
      ["uno:2 pir:OUT", "pir:GND uno:GND.1", "pir:VCC uno:5V"],
    );
    expect(modelBindings(project)).toEqual([
      {
        part: project.parts[1],
        model: "pir",
        pins: { VCC: undefined, OUT: "D2", GND: undefined },
        props: { delayTime: 2, inhibitTime: 1.2, retrigger: true },
      },
    ]);
  });

  it("stepper and biaxial stepper count the Stepper library's steps", () => {
    const runner = fixture("stepper");
    const out = serial(runner);
    const devices = attach(
      runner,
      circuit(
        [
          { id: "m", type: "stepper-motor" },
          { id: "clock", type: "biaxial-stepper" },
        ],
        [
          "uno:8 m:A+",
          "uno:9 m:A-",
          "uno:10 m:B+",
          "uno:11 m:B-",
          "uno:8 clock:A1+",
          "uno:9 clock:A1-",
          "uno:10 clock:B1+",
          "uno:11 clock:B1-",
          "uno:4 clock:A2+",
          "uno:5 clock:A2-",
          "uno:6 clock:B2+",
          "uno:7 clock:B2-",
        ],
      ),
    );
    runner.runFor(600);
    expect(out()).toBe("a\r\nb\r\n");
    expect((devices.m as StepperMotor).steps).toBe(70);
    const clock = devices.clock as BiaxialStepper;
    expect([clock.outer.steps, clock.inner.steps]).toEqual([70, -50]);
  });

  it("LED ring shows the 16 colours the NeoPixel sketch sets", () => {
    const runner = fixture("led_ring");
    const { ring } = attach(
      runner,
      circuit([{ id: "ring", type: "led-ring" }], ["uno:2 ring:DIN"]),
    ) as { ring: Ws2812Strip };
    runner.runFor(20);
    expect(ring.pixels).toHaveLength(16);
    expect(ring.pixels[15]).toEqual({ r: 240, g: 15, b: 15 });
  });

  it("rotary dialer digits reach the sketch", () => {
    const runner = fixture("rotary_dialer");
    const out = serial(runner);
    const { dial } = attach(
      runner,
      circuit(
        [{ id: "dial", type: "rotary-dialer" }],
        ["uno:2 dial:DIAL", "uno:3 dial:PULSE", "dial:GND uno:GND.1"],
      ),
    ) as { dial: RotaryDialer };
    runner.runFor(10);
    for (const d of [4, 2]) {
      dial.dial(d);
      runner.runFor(1300);
    }
    expect(out()).toBe("4\r\n2\r\n");
  });

  it("PIR uses the part's delayTime", () => {
    const runner = fixture("pir");
    const out = serial(runner);
    const { pir } = attach(
      runner,
      circuit(
        [{ id: "pir", type: "pir-motion-sensor", props: { delayTime: 0.25 } }],
        ["uno:2 pir:OUT"],
      ),
    ) as { pir: PirSensor };
    runner.runFor(50);
    pir.motion();
    runner.runFor(400);
    const times = out()
      .trim()
      .split(/\r\n/)
      .map((l) => Number(l.slice(2)));
    expect(times[1]! - times[0]!).toBeCloseTo(250, -1);
  });

  it("gas sensor ppm moves analogRead and DOUT", () => {
    const runner = fixture("gas_sensor");
    const out = serial(runner);
    const { gas } = attach(
      runner,
      circuit([{ id: "gas", type: "gas-sensor" }], ["uno:A0 gas:AOUT", "uno:2 gas:DOUT"]),
    ) as { gas: GasSensor };
    runner.runFor(60);
    expect(out().trim().split(/\r\n/).at(-1)).toMatch(/ ok$/);
    gas.ppm = 9000;
    runner.runFor(60);
    expect(out().trim().split(/\r\n/).at(-1)).toMatch(/ GAS$/);
  });

  it("every part of this batch names a model the simulator glue knows", () => {
    const known = new Set([...Object.keys(DEVICE_MODELS), ...Object.keys(CIRCUIT_MODELS)]);
    for (const type of [
      "rotary-dialer",
      "stepper-motor",
      "biaxial-stepper",
      "led-ring",
      "relay",
      "pir-motion-sensor",
      "gas-sensor",
    ])
      expect(known.has(PARTS[type]!.model!)).toBe(true);
  });
});

describe("relay model (resolveWithModels)", () => {
  it("Blink on the coil switches the lamp between NO and NC with no manual energized prop", () => {
    const project = circuit(
      [
        { id: "k", type: "relay" },
        { id: "r", type: "resistor" },
        { id: "led1", type: "led" },
        { id: "r2", type: "resistor" },
        { id: "led2", type: "led" },
      ],
      [
        "uno:13 k:COIL1",
        "k:COIL2 uno:GND.1",
        "uno:5V k:P1",
        "k:NO1 r:1",
        "r:2 led1:A",
        "led1:C uno:GND.2",
        "k:NC1 r2:1",
        "r2:2 led2:A",
        "led2:C uno:GND.3",
      ],
    );
    const runner = fixture("blink");
    let on = 0;
    for (let ms = 0; ms < 1000; ms += 5) {
      runner.runFor(5);
      const { port, bit } = pinOf("D13");
      const ddr = runner.cpu.data[runner.ports[port].portConfig.DDR] ?? 0;
      const board: BoardState = { outputs: {} };
      if (ddr & (1 << bit)) board.outputs.D13 = runner.readPin("D13");
      const { project: settled, resolution } = resolveWithModels(project, board);
      const coil = board.outputs.D13 === true;
      expect(settled.parts.find((p) => p.id === "k")?.props.energized).toBe(coil);
      expect(resolution.parts.led1?.lit).toBe(coil);
      expect(resolution.parts.led2?.lit).toBe(!coil);
      if (coil) on++;
    }
    expect(on).toBeGreaterThan(50);
    expect(on).toBeLessThan(150);
  });

  it("one relay can drive the coil of a second relay (settles in a few passes)", () => {
    const project = circuit(
      [
        { id: "k1", type: "relay" },
        { id: "k2", type: "relay" },
        { id: "led", type: "led" },
      ],
      [
        "uno:13 k1:COIL1",
        "k1:COIL2 uno:GND.1",
        "uno:5V k1:P1",
        "k1:NO1 k2:COIL1",
        "k2:COIL2 uno:GND.2",
        "uno:5V k2:P1",
        "k2:NO1 led:A",
        "led:C uno:GND.3",
      ],
    );
    const on = resolveWithModels(project, { outputs: { D13: true } });
    expect(on.resolution.parts.led?.lit).toBe(true);
    const off = resolveWithModels(on.project, { outputs: { D13: false } });
    expect(off.resolution.parts.led?.lit).toBe(false);
  });
});
