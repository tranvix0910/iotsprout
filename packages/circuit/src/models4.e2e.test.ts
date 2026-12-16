import { readFileSync } from "node:fs";
import {
  AvrRunner,
  DEVICE_MODELS,
  attachModel,
  loadHex,
  type HeartBeatSensor,
  type Hx711,
  type SoundSensor,
} from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { modelBindings } from "./models";
import { PARTS } from "./parts";
import { circuit } from "./testing";

const fixture = (name: string) =>
  new AvrRunner(
    loadHex(
      readFileSync(new URL(`../../sim-core/test/fixtures/${name}.hex`, import.meta.url), "utf8"),
    ),
  );

/** Attach every model part in the project, the way the simulator glue will. */
function attachAll(runner: AvrRunner, project: ReturnType<typeof circuit>) {
  const devices: Record<string, object> = {};
  for (const b of modelBindings(project)) {
    const inst = attachModel(runner, b.model, b);
    if (inst) devices[b.part] = inst.device;
  }
  return devices;
}

const serial = (runner: AvrRunner) => {
  let s = "";
  runner.onSerial((t) => (s += t));
  return () => s.trim().split(/\r\n/);
};

describe("device models found through the part's model field", () => {
  it.each([
    "flame-sensor",
    "big-sound-sensor",
    "small-sound-sensor",
    "heart-beat-sensor",
    "mpu6050",
    "hx711",
  ])("%s names a model sim-core implements", (type) => {
    expect(Object.keys(DEVICE_MODELS)).toContain(PARTS[type]!.model);
  });

  it("traces pins to board pins, supplies and ground", () => {
    const project = circuit(
      [{ id: "imu", type: "mpu6050" }],
      [
        "uno:A4 imu:SDA",
        "uno:A5 imu:SCL",
        "uno:5V imu:VCC",
        "uno:GND.1 imu:GND",
        "imu:AD0 uno:GND.2",
      ],
    );
    const [b] = modelBindings(project);
    expect(b).toMatchObject({
      part: "imu",
      model: "mpu6050",
      pins: { SDA: "A4", SCL: "A5", VCC: "high", GND: "low", AD0: "low", INT: undefined },
    });
    expect(b!.props.accelZ).toBe(1);
  });

  it("MPU6050 wired to A4/A5 answers the Adafruit library; AD0 high moves it to 0x69", () => {
    const wiring = (ad0: string) =>
      circuit(
        [{ id: "imu", type: "mpu6050", props: { accelX: 0.5, rotationX: 90 } }],
        ["uno:A4 imu:SDA", "uno:A5 imu:SCL", `imu:AD0 uno:${ad0}`],
      );
    let runner = fixture("mpu6050");
    let lines = serial(runner);
    attachAll(runner, wiring("GND.1"));
    runner.runFor(700);
    expect(lines()[0]).toBe("ok");
    expect(lines()[1]!.split(" ").slice(0, 4)).toEqual(["4.90", "0.00", "9.81", "1.571"]);

    runner = fixture("mpu6050");
    lines = serial(runner);
    attachAll(runner, wiring("5V"));
    runner.runFor(300);
    expect(lines()).toEqual(["no mpu"]);
  });

  it("HX711 type sets the cell capacity and load the reading", () => {
    const runner = fixture("hx711");
    const lines = serial(runner);
    const devices = attachAll(
      runner,
      circuit(
        [{ id: "scale", type: "hx711", props: { type: "5kg", load: 2 } }],
        ["uno:3 scale:DT", "uno:2 scale:SCK"],
      ),
    );
    runner.runFor(700);
    const hx = devices.scale as Hx711;
    expect(hx.capacity).toBe(5);
    expect(Number(lines().at(-1))).toBe(hx.raw());
    expect(hx.raw()).toBeGreaterThan(0);
  });

  it("flame sensor: a flame pulls AOUT down and DOUT low", () => {
    const runner = fixture("sensor_module");
    const lines = serial(runner);
    const project = circuit(
      [{ id: "f", type: "flame-sensor", props: { flame: 0.8 } }],
      ["uno:A0 f:AOUT", "uno:2 f:DOUT"],
    );
    attachAll(runner, project);
    runner.runFor(120);
    expect(lines().at(-1)).toBe(`${Math.round(0.2 * 1023)} 0`);
  });

  it("sound sensors share one model with level and frequency props", () => {
    for (const type of ["big-sound-sensor", "small-sound-sensor"]) {
      const runner = fixture("sound");
      const lines = serial(runner);
      const devices = attachAll(
        runner,
        circuit(
          [{ id: "mic", type, props: { level: 0.6, frequency: 200 } }],
          ["uno:A0 mic:AOUT", "uno:2 mic:DOUT"],
        ),
      );
      runner.runFor(120);
      expect((devices.mic as SoundSensor).level).toBe(0.6);
      const [p2p, pulses] = lines().at(-1)!.split(" ").map(Number);
      expect(p2p).toBeGreaterThan(590);
      expect(Math.abs(pulses! - 10)).toBeLessThanOrEqual(1);
    }
  });

  it("heart beat sensor takes its rate from the bpm prop", () => {
    const runner = fixture("analog_read");
    const devices = attachAll(
      runner,
      circuit([{ id: "hb", type: "heart-beat-sensor", props: { bpm: 90 } }], ["uno:A0 hb:OUT"]),
    );
    expect((devices.hb as HeartBeatSensor).bpm).toBe(90);
  });

  it("an analog output wired to a digital-only pin is left unread instead of throwing", () => {
    const runner = fixture("sensor_module");
    const lines = serial(runner);
    const project = circuit(
      [
        { id: "f", type: "flame-sensor", props: { flame: 0.8 } },
        { id: "mic", type: "big-sound-sensor" },
        { id: "hb", type: "heart-beat-sensor" },
      ],
      ["uno:7 f:AOUT", "uno:2 f:DOUT", "uno:8 mic:AOUT", "uno:9 hb:OUT"],
    );
    expect(() => attachAll(runner, project)).not.toThrow();
    runner.runFor(120);
    expect(lines().at(-1)!.endsWith(" 0")).toBe(true); // DOUT still works
  });

  it("unwired parts attach without driving anything", () => {
    const runner = fixture("analog_read");
    const project = circuit(
      ["flame-sensor", "big-sound-sensor", "heart-beat-sensor", "mpu6050", "hx711"].map(
        (type, i) => ({
          id: `p${i}`,
          type,
        }),
      ),
      [],
    );
    expect(() => attachAll(runner, project)).not.toThrow();
    runner.runFor(50);
  });
});
