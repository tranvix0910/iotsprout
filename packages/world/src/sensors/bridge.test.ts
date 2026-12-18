import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { AvrRunner, attachModel, loadHex, type ModelRunner } from "@iotsprout/sim-core";
import { initPhysics } from "../rapier";
import { twoWheelCar, type RobotSpecInput, type SensorMount } from "@iotsprout/robot";
import { Lockstep } from "../lockstep";
import { World } from "../world";
import type { WorldSpecInput } from "../worldSpec";
import { sensorPlugin } from "./bridge";
import {
  coneRays,
  courseAndSpeed,
  earthFieldBody,
  geoOf,
  isaPressure,
  mountQuat,
  reflectance,
  specificForce,
} from "./physics";
import { yaw } from "../math";

const fixture = (name: string) =>
  readFileSync(new URL(`../../../sim-core/test/fixtures/${name}.hex`, import.meta.url), "utf8");

beforeAll(() => initPhysics());

const i2c = { VCC: "high", GND: "low", SDA: "A4", SCL: "A5" };

/** A 2WD car with sensors, on a world, with firmware and device models attached. */
function rig(opts: {
  hex?: string;
  models?: { part: string; model: string; pins: Record<string, string>; props?: object }[];
  sensors: Partial<SensorMount>[];
  world?: WorldSpecInput;
  robot?: Partial<RobotSpecInput>;
  seed?: number;
}) {
  const runner = new AvrRunner(loadHex(opts.hex ?? fixture("busy_loop")));
  let out = "";
  runner.onSerial((t) => (out += t));
  const devices = new Map<string, object>();
  for (const m of opts.models ?? []) {
    const inst = attachModel(runner as unknown as ModelRunner, m.model, {
      part: m.part,
      pins: m.pins,
      props: (m.props ?? {}) as Record<string, number>,
    })!;
    devices.set(m.part, inst.device);
  }
  const world = new World(
    { ...twoWheelCar(), ...opts.robot, sensors: opts.sensors as SensorMount[] },
    opts.world ?? { version: 1 },
    { seed: opts.seed ?? 7, plugins: [sensorPlugin((p) => devices.get(p))] },
  );
  const loop = new Lockstep(world, runner);
  return {
    world,
    devices,
    run: (ms: number) => loop.runFor(ms),
    serial: () => out,
    last: () => out.trim().split(/\r?\n/).at(-1)!,
  };
}

/** A wall across the floor, its near face `d` m in front of x = 0 (the car's centre). */
const wallAt = (d: number): WorldSpecInput => ({
  version: 1,
  walls: [{ from: [d + 0.006, -1], to: [d + 0.006, 1], height: 0.3, thickness: 0.012 }],
});

describe("sensor physics (textbook formulas)", () => {
  it("specific force: +1 g up at rest, 0 in free fall, tilted by the body's rotation", () => {
    const level = { x: 0, y: 0, z: 0, w: 1 };
    expect(specificForce(level, { x: 0, y: 0, z: 0 }, 9.80665).y).toBeCloseTo(1, 9);
    expect(specificForce(level, { x: 0, y: -9.80665, z: 0 }, 9.80665).y).toBeCloseTo(0, 9);
    // Nose up 10° (rotation about +z): gravity shows up on −x of the body.
    const h = (10 * Math.PI) / 360;
    const f = specificForce(
      { x: 0, y: 0, z: Math.sin(h), w: Math.cos(h) },
      { x: 0, y: 0, z: 0 },
      9.80665,
    );
    expect((Math.atan2(f.x, f.y) * 180) / Math.PI).toBeCloseTo(10, 6);
  });

  it("standard atmosphere: 1013.25 hPa at sea level, 898.75 hPa at 1000 m (ICAO table)", () => {
    expect(isaPressure(0)).toBeCloseTo(1013.25, 6);
    expect(isaPressure(1000)).toBeCloseTo(898.75, 1);
    expect(isaPressure(5000)).toBeCloseTo(540.48, 0);
  });

  it("geographic position, course and speed from the floor frame", () => {
    const o = { lat: 45, lon: 10, alt: 100 };
    const north = geoOf(o, 0, -111.2); // ~0.001° of latitude
    expect(north.lat - 45).toBeCloseTo(0.001, 5);
    const east = geoOf(o, 78.6, 0); // 0.001° of longitude at 45°
    expect(east.lon - 10).toBeCloseTo(0.001, 5);
    expect(courseAndSpeed(1, 0)).toEqual({ course: 90, speed: 3.6 });
    expect(courseAndSpeed(0, -1).course).toBeCloseTo(0, 9);
    expect(courseAndSpeed(0, 1).course).toBeCloseTo(180, 9);
  });

  it("the compass field turns with heading and keeps its dip", () => {
    const f0 = earthFieldBody(yaw(0));
    expect(f0.z).toBeLessThan(0); // facing +x (east), north is to the left (−z)
    const fn = earthFieldBody(yaw(90)); // facing −z, north
    expect(fn.x).toBeGreaterThan(0);
    expect((Math.atan2(-fn.y, Math.hypot(fn.x, fn.z)) * 180) / Math.PI).toBeCloseTo(66, 6);
  });

  it("cone rays stay within 7.5° of the axis; reflectance is luminance", () => {
    for (const r of coneRays(15))
      expect((Math.acos(r.x) * 180) / Math.PI).toBeLessThanOrEqual(7.5 + 1e-9);
    expect(reflectance("#ffffff")).toBeCloseTo(1, 9);
    expect(reflectance("#111111")).toBeLessThan(0.1);
    const q = mountQuat(0, -90);
    expect(q.z).toBeCloseTo(-Math.SQRT1_2, 9);
  });
});

describe("T15.3 bridges, firmware in lockstep", () => {
  it("HC-SR04: with a wall at 50 cm the sketch prints 50 ± 1 cm", () => {
    const r = rig({
      hex: fixture("sonar_cm"),
      models: [{ part: "sonar", model: "hc-sr04", pins: { TRIG: "D9", ECHO: "D10" } }],
      // The sonar's face is at the car's nose, 10 cm in front of its centre.
      sensors: [{ part: "sonar", kind: "sonar", position: [0.1, 0.02, 0] }],
      world: wallAt(0.6),
    });
    r.run(700);
    const values = r.serial().trim().split(/\r?\n/).slice(-5).map(Number);
    for (const cm of values) expect(Math.abs(cm - 50)).toBeLessThanOrEqual(1);
  });

  it("MPU6050: robot tilted 10° nose-up reads 10 ± 0.5° (seeded noise and bias)", () => {
    // A ramp is easiest as a tilted chassis held still: the chassis is spawned on a box ramp.
    const ramp = 10;
    const r = rig({
      hex: fixture("mpu_tilt"),
      models: [{ part: "imu", model: "mpu6050", pins: i2c }],
      sensors: [{ part: "imu", kind: "imu", position: [0, 0.02, 0] }],
      world: {
        version: 1,
        obstacles: [
          {
            shape: "box",
            size: [2, 0.02, 1],
            position: [0, 0, 0],
            heading: 0,
          },
        ],
      },
    });
    // Tilt the whole robot about its right (+z) axis and let it settle on its wheels and the box.
    const h = (ramp * Math.PI) / 360;
    const q = { x: 0, y: 0, z: Math.sin(h), w: Math.cos(h) };
    for (const b of [r.world.chassis, ...r.world.wheels.map((w) => w.body)]) {
      b.setRotation(q, true);
      b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
    // Hold the chassis still: fixed in place, the IMU sees gravity only.
    r.world.chassis.setBodyType(1 /* Fixed */, true);
    r.run(800);
    const [pitch, rate] = r.last().split(" ").map(Number);
    expect(Math.abs(pitch! - ramp)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(rate!)).toBeLessThan(2); // only the gyro's bias
  });

  it("QMC5883L: the heading the sketch computes is within 2° of the robot's", () => {
    for (const heading of [0, 60, 135, 250]) {
      const r = rig({
        hex: fixture("qmc5883l"),
        models: [{ part: "compass", model: "qmc5883l", pins: i2c }],
        sensors: [{ part: "compass", kind: "compass", position: [0, 0.03, 0] }],
        world: { version: 1, spawn: { position: [0, 0], heading } },
      });
      r.run(300);
      const shown = Number(r.last().split(" ")[3]);
      // The world's heading is counter-clockwise from +x (east); a compass heading is clockwise
      // from north (−z): compass = 90 − world heading.
      const want = (((90 - heading) % 360) + 360) % 360;
      const err = Math.abs(((shown - want + 540) % 360) - 180);
      expect(err).toBeLessThanOrEqual(2);
    }
  });

  it("is deterministic: the same seed gives the same readings", () => {
    const go = () => {
      const r = rig({
        hex: fixture("mpu_tilt"),
        models: [{ part: "imu", model: "mpu6050", pins: i2c }],
        sensors: [{ part: "imu", kind: "imu" }],
        seed: 42,
      });
      r.run(400);
      return r.serial();
    };
    expect(go()).toBe(go());
  });
});

describe("T15.3 bridges, device inputs", () => {
  it("line sensors read the floor colour under each eye", () => {
    const r = rig({
      models: [
        {
          part: "qtr",
          model: "qtr-8",
          pins: Object.fromEntries(
            Array.from({ length: 8 }, (_, i) => [String(i + 1), `D${i + 2}`]),
          ),
        },
      ],
      sensors: [{ part: "qtr", kind: "line", position: [0.09, -0.01, 0] }],
      world: {
        version: 1,
        // A black line along x, slightly to the robot's left (−z): under eyes 3 and 4.
        floor: {
          kind: "flat",
          size: [4, 4],
          lines: [
            {
              points: [
                [-1, -0.0095],
                [2, -0.0095],
              ],
              width: 0.019,
              color: "#111111",
            },
          ],
        },
      },
    });
    r.run(5);
    const refl = Array.from((r.devices.get("qtr") as { reflectance: Float64Array }).reflectance);
    const dark = refl.map((v) => v < 0.5);
    expect(dark).toEqual([false, false, true, true, false, false, false, false]);
  });

  it("the 3-channel TCRT5000 tracker reports the line under its middle eye", () => {
    const r = rig({
      models: [{ part: "trk", model: "line-sensor", pins: { OUT1: "D2", OUT2: "D3", OUT3: "D4" } }],
      sensors: [{ part: "trk", kind: "line", position: [0.09, -0.01, 0] }],
      world: {
        version: 1,
        floor: {
          kind: "flat",
          size: [4, 4],
          lines: [
            {
              points: [
                [-1, 0],
                [2, 0],
              ],
              width: 0.019,
              color: "#111111",
            },
          ],
        },
      },
    });
    r.run(2);
    const trk = r.devices.get("trk") as { onLine(i: number): boolean };
    expect([0, 1, 2].map((i) => trk.onLine(i))).toEqual([false, true, false]);
  });

  it("IR obstacle and ToF see the wall, bumper and limit switch feel contact", () => {
    const r = rig({
      models: [
        { part: "ir", model: "ir-obstacle", pins: { OUT: "D2" } },
        { part: "tof", model: "vl53l0x", pins: i2c },
        { part: "bump", model: "limit-switch", pins: { SIG: "D3" } },
      ],
      sensors: [
        { part: "ir", kind: "ir-obstacle", position: [0.1, 0, 0] },
        { part: "tof", kind: "tof", position: [0.1, 0, 0], noise: 0 },
        { part: "bump", kind: "bumper", position: [0.105, 0, 0], size: [0.012, 0.02, 0.1] },
      ],
      world: wallAt(0.18),
    });
    r.run(2);
    const ir = r.devices.get("ir") as { distance: number; detected: boolean };
    const tof = r.devices.get("tof") as { distance: number };
    expect(ir.distance).toBeCloseTo(8, 0);
    expect(ir.detected).toBe(true);
    expect(tof.distance).toBeCloseTo(80, 0);
    expect((r.devices.get("bump") as { pressed: boolean }).pressed).toBe(false);
    // Drive into the wall.
    r.world.setInput("left", 0.6);
    r.world.setInput("right", 0.6);
    r.run(1500);
    expect((r.devices.get("bump") as { pressed: boolean }).pressed).toBe(true);
  });

  it("wheel encoders follow the wheel; BMP280, GPS and INA219 follow the robot", () => {
    const r = rig({
      models: [
        { part: "enc", model: "wheel-encoder", pins: { A: "D2", B: "D3" } },
        { part: "baro", model: "bmp280", pins: i2c },
        { part: "gps", model: "gps-neo6m", pins: { TX: "D4" } },
        { part: "ina", model: "ina219", pins: i2c },
      ],
      sensors: [
        { part: "enc", kind: "encoder", wheel: "left" },
        { part: "baro", kind: "barometer", noise: 0 },
        { part: "gps", kind: "gps", noise: 0 },
        { part: "ina", kind: "power" },
      ],
      world: { version: 1, geoOrigin: { lat: 21.0285, lon: 105.8542, alt: 1000 } },
      robot: {
        battery: {
          params: { chemistry: "liion", cells: 2, capacity: 2000, internalResistance: 0.1 },
        },
      },
    });
    r.world.setInput("left", 1);
    r.world.setInput("right", 1);
    r.run(1000);
    const enc = r.devices.get("enc") as { angle: number };
    const left = r.world.wheels[0]!;
    // Wheel turned: angle = distance / radius roughly; compare to the chassis travel.
    const x = r.world.chassis.translation().x;
    // The wheel slips a little while the car accelerates from rest at full duty (the kit car
    // carries 57% of its 353 g on the drive wheels, so about 9% slip on a full 2S pack).
    expect(enc.angle / (x / 0.0325)).toBeGreaterThan(1);
    expect(enc.angle / (x / 0.0325)).toBeLessThan(1.12);
    expect(left.current).toBeGreaterThan(0);
    const baro = r.devices.get("baro") as { pressure: number };
    expect(baro.pressure).toBeCloseTo(isaPressure(1000.03), 1);
    const gps = r.devices.get("gps") as {
      latitude: number;
      longitude: number;
      course: number;
      speed: number;
    };
    expect(gps.latitude).toBeCloseTo(21.0285, 4);
    expect(gps.longitude - 105.8542).toBeGreaterThan(0); // drove east
    expect(gps.course).toBeCloseTo(90, -1);
    expect(gps.speed).toBeGreaterThan(1);
    const ina = r.devices.get("ina") as { busVoltage: number; current: number };
    expect(ina.busVoltage).toBeGreaterThan(7);
    expect(ina.busVoltage).toBeLessThan(8.4);
    expect(ina.current).toBeGreaterThan(0);
  });

  it("the lidar casts real rays; the colour sensor sees a red floor patch", () => {
    const r = rig({
      models: [
        { part: "lidar", model: "rplidar-a1", pins: { TX: "D0", RX: "D1" } },
        { part: "rgb", model: "tcs34725", pins: i2c },
      ],
      sensors: [
        { part: "lidar", kind: "lidar", position: [0, 0.05, 0] },
        { part: "rgb", kind: "color", position: [0.05, -0.01, 0], pitch: -90 },
      ],
      world: {
        ...wallAt(1),
        floor: {
          kind: "flat",
          size: [4, 4],
          lines: [
            {
              points: [
                [0, 0],
                [0.1, 0],
              ],
              width: 0.1,
              color: "#d01010",
            },
          ],
        },
      },
    });
    r.run(21); // the colour sensor refreshes every 20 ms
    const lidar = r.devices.get("lidar") as { range: (deg: number) => number };
    expect(lidar.range(0)).toBeCloseTo(1, 1);
    expect(lidar.range(180)).toBe(Infinity);
    const rgb = r.devices.get("rgb") as { r: number; g: number; b: number };
    expect([rgb.r, rgb.g, rgb.b]).toEqual([0xd0, 0x10, 0x10]);
  });

  it("skips mounts without a device, or with the wrong one", () => {
    const r = rig({
      models: [{ part: "led", model: "ir-obstacle", pins: { OUT: "D2" } }],
      sensors: [
        { part: "missing", kind: "sonar" },
        { part: "led", kind: "imu" },
      ],
    });
    expect(() => r.run(5)).not.toThrow();
  });
});

describe("sensor bridge in the robot worker's SimulationHost", () => {
  it("feeds the HC-SR04 the page attached, so the sketch measures the sandbox wall", async () => {
    const { SimulationHost } = await import("@iotsprout/sim-core");
    const { physicsFactory } = await import("../physicsFactory");
    const { sensorBridge } = await import("./bridge");
    const sent: { type: string; text?: string }[] = [];
    let t = 0;
    const queue: (() => void)[] = [];
    const host = new SimulationHost(
      (m) => sent.push(m as { type: string; text?: string }),
      { now: () => t, schedule: (fn) => queue.push(fn) },
      physicsFactory([sensorBridge]),
    );
    host.handle({
      type: "load",
      hex: fixture("sonar_cm"),
      models: [{ part: "sonar1", model: "hc-sr04", pins: { TRIG: "D9", ECHO: "D10" }, props: {} }],
    });
    host.handle({
      type: "robot",
      robot: {
        ...twoWheelCar(),
        sensors: [{ part: "sonar1", kind: "sonar", position: [0.1, 0.02, 0] }],
      },
      world: wallAt(0.4),
    });
    await host.robotReady;
    for (let i = 0; i < 40; i++) {
      t += 16;
      queue.shift()?.();
    }
    const text = sent
      .filter((m) => m.type === "serial")
      .map((m) => m.text)
      .join("");
    const cm = text.trim().split(/\r?\n/).slice(-3).map(Number);
    for (const v of cm) expect(Math.abs(v - 30)).toBeLessThanOrEqual(1);
  });
});
