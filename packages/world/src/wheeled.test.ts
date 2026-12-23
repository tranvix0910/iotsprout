/**
 * The wheeled robots of T15.13 in Rapier: each one sits level on its wheels and casters, drives
 * straight at equal duties, and turns at opposite duties; the vacuum's bumper and cliff sensors,
 * the scanning sonar on its servo and the AGV's RFID reader read the sandbox.
 */
import {
  fourWheelCar,
  lineCar5,
  robotVacuum,
  scanCar,
  sonarCar,
  wallCar,
  warehouseAgv,
  type RobotSpecInput,
} from "@iotsprout/robot";
import { AvrRunner, attachModel, loadHex, type ModelRunner } from "@iotsprout/sim-core";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { initPhysics } from "./rapier";
import { sensorPlugin } from "./sensors/bridge";
import { attitude } from "./telemetry";
import { World } from "./world";
import type { WorldSpecInput } from "./worldSpec";
import { SANDBOXES } from "./sandboxes";

beforeAll(() => initPhysics());

const fixture = (name: string) =>
  readFileSync(new URL(`../../sim-core/test/fixtures/${name}.hex`, import.meta.url), "utf8");

const floor: WorldSpecInput = { version: 1, floor: { kind: "flat", size: [8, 8] } };

function drive(robot: RobotSpecInput, left: number, right: number, ms: number) {
  const w = new World(robot, floor);
  w.setInput("l298n1:A", left);
  w.setInput("l298n1:B", right);
  w.run(ms);
  const t = w.chassis.translation();
  const a = attitude(w.chassis.rotation());
  w.free();
  return { x: t.x, z: t.z, ...a };
}

const robots: [string, () => RobotSpecInput][] = [
  ["sonar car (W1)", sonarCar],
  ["5-eye line car (W1)", lineCar5],
  ["scanning sonar car (W1)", scanCar],
  ["wall follower (W1)", wallCar],
  ["4WD skid steer (W2)", fourWheelCar],
  ["robot vacuum (W12)", robotVacuum],
  ["warehouse AGV (W13)", warehouseAgv],
];

describe("wheeled robots drive", { timeout: 30_000 }, () => {
  for (const [name, make] of robots)
    it(`${name}: level at rest, straight at equal duty, turns at opposite duty`, () => {
      const rest = drive(make(), 0, 0, 500);
      expect(Math.abs(rest.pitch), "pitch at rest").toBeLessThan(3);
      expect(Math.abs(rest.roll), "roll at rest").toBeLessThan(2);
      expect(Math.hypot(rest.x, rest.z), "creep at rest").toBeLessThan(0.01);
      const straight = drive(make(), 0.8, 0.8, 1500);
      expect(straight.x, "forward").toBeGreaterThan(0.2);
      expect(Math.abs(straight.z), "drift").toBeLessThan(0.05 * straight.x);
      expect(Math.abs(straight.heading), "heading").toBeLessThan(5);
      // Left wheel back, right forward: spins left (heading grows). 250 ms stays under a half
      // turn even for the fastest robot.
      const spin = drive(make(), -0.8, 0.8, 250);
      expect(spin.heading, "spin").toBeGreaterThan(15);
      expect(Math.hypot(spin.x, spin.z), "spins on the spot").toBeLessThan(0.08);
    });
});

/** A world with device models for named parts, the bridge feeding them. */
function rig(
  robot: RobotSpecInput,
  world: WorldSpecInput,
  models: { part: string; model: string; pins: Record<string, string>; props?: object }[],
) {
  const runner = new AvrRunner(loadHex(fixture("busy_loop")));
  const devices = new Map<string, object>();
  for (const m of models)
    devices.set(
      m.part,
      attachModel(runner as unknown as ModelRunner, m.model, {
        part: m.part,
        pins: m.pins,
        props: (m.props ?? {}) as Record<string, number>,
      })!.device,
    );
  const w = new World(robot, world, { seed: 3, plugins: [sensorPlugin((p) => devices.get(p))] });
  return { w, devices };
}

describe("wheeled robot sensors", { timeout: 30_000 }, () => {
  it("vacuum: the bumper presses on a wall, the cliff sensors see the floor and lose it at an edge", () => {
    const world: WorldSpecInput = {
      version: 1,
      // The floor ends 0.4 m ahead: a stair edge.
      floor: { kind: "flat", size: [0.8, 2] },
      walls: [{ from: [0.2, -1], to: [0.2, 1], height: 0.1, thickness: 0.02 }],
    };
    const { w, devices } = rig(robotVacuum(), { ...world, walls: [] }, [
      { part: "bump1", model: "limit-switch", pins: { SIG: "D2" } },
      { part: "cliffL", model: "ir-obstacle", pins: { OUT: "D3" } },
      { part: "cliffR", model: "ir-obstacle", pins: { OUT: "D4" } },
    ]);
    w.run(50);
    const cliffL = devices.get("cliffL") as { distance: number; detected: boolean };
    // Mounted 2–3 cm above the floor, well inside the module's 10 cm range.
    expect(cliffL.distance).toBeLessThan(4);
    expect(cliffL.detected).toBe(true);
    // Drive toward the edge (+x, floor ends at 0.4 m): the front sensors lose the floor first.
    w.setInput("l298n1:A", 0.5);
    w.setInput("l298n1:B", 0.5);
    let lost: number | undefined;
    for (let i = 0; i < 3000 && lost === undefined; i++) {
      w.step();
      if (!(devices.get("cliffR") as { detected: boolean }).detected)
        lost = w.chassis.translation().x;
    }
    expect(lost).toBeDefined();
    // The sensors sit 7.4 cm ahead of the centre: they see the edge with the centre ~33 cm out,
    // 2 cm before the front caster (4.5 + 0.8 cm ahead) gets there: room to brake.
    expect(lost!).toBeGreaterThan(0.31);
    expect(lost!).toBeLessThan(0.34);
    w.free();

    const b = rig(robotVacuum(), world, [
      { part: "bump1", model: "limit-switch", pins: { SIG: "D2" } },
    ]);
    b.w.run(20);
    expect((b.devices.get("bump1") as { pressed: boolean }).pressed).toBe(false);
    b.w.setInput("l298n1:A", 0.6);
    b.w.setInput("l298n1:B", 0.6);
    b.w.run(1500);
    expect((b.devices.get("bump1") as { pressed: boolean }).pressed).toBe(true);
    b.w.free();
  });

  it("scanning sonar: the servo turns the head and the sonar sees the wall it points at", () => {
    // A wall 30 cm to the left of the car (−z), nothing ahead.
    const world: WorldSpecInput = {
      version: 1,
      floor: { kind: "flat", size: [4, 4] },
      walls: [{ from: [-1, -0.3], to: [1, -0.3], height: 0.2, thickness: 0.02 }],
    };
    const { w, devices } = rig(scanCar(), world, [
      { part: "sonar1", model: "hc-sr04", pins: { TRIG: "D11", ECHO: "D12" } },
    ]);
    const sonar = devices.get("sonar1") as { distance: number };
    // 1500 µs: straight ahead, nothing in range.
    w.setInput("servo1", 1500);
    w.run(600);
    expect(sonar.distance).toBeGreaterThan(300);
    // The Servo library's 180° (2400 µs) turns the head left: the wall is ~29 cm away.
    w.setInput("servo1", 2400);
    w.run(800);
    expect(sonar.distance).toBeGreaterThan(24);
    expect(sonar.distance).toBeLessThan(32);
    w.free();
  });

  it("wall follower: the side sonar measures the wall on the right", () => {
    const world: WorldSpecInput = {
      version: 1,
      floor: { kind: "flat", size: [4, 4] },
      walls: [{ from: [-1, 0.2], to: [1, 0.2], height: 0.2, thickness: 0.02 }],
    };
    const { w, devices } = rig(wallCar(), world, [
      { part: "side1", model: "hc-sr04", pins: { TRIG: "D11", ECHO: "D12" } },
    ]);
    w.run(50);
    // The wall face is at z 0.19; the sensor face at z 0.068.
    expect((devices.get("side1") as { distance: number }).distance).toBeCloseTo(12.2, 0);
    w.free();
  });

  it("AGV: the RC522 has a card only while it is over a floor tag", () => {
    const world: WorldSpecInput = {
      version: 1,
      floor: { kind: "flat", size: [4, 4] },
      tags: [{ uid: "A1B2C3D4", position: [0.3, 0] }],
    };
    const { w, devices } = rig(warehouseAgv(), world, [
      {
        part: "rfid1",
        model: "mfrc522",
        pins: { SDA: "D10", SCK: "D13", MOSI: "D11", MISO: "D12", RST: "D9" },
      },
    ]);
    const reader = devices.get("rfid1") as { card?: { uid: number[] } };
    w.run(40);
    expect(reader.card).toBeUndefined();
    w.setInput("l298n1:A", 0.5);
    w.setInput("l298n1:B", 0.5);
    const seen: number[] = [];
    for (let i = 0; i < 2500; i++) {
      w.step();
      if (reader.card) seen.push(w.chassis.translation().x);
    }
    expect(seen.length).toBeGreaterThan(0);
    // The reader is 4 cm ahead of the centre, so the tag reads with the centre near x 0.26.
    expect(Math.min(...seen)).toBeGreaterThan(0.2);
    expect(Math.max(...seen)).toBeLessThan(0.32);
    w.free();
  });

  it("every sample sandbox of T15.13 builds", () => {
    for (const id of [
      "line-easy",
      "line-medium",
      "line-hard",
      "obstacle-room",
      "corridor",
      "living-room",
      "warehouse",
    ]) {
      const make = SANDBOXES[id];
      expect(make, id).toBeDefined();
      const w = new World(sonarCar(), make!());
      w.run(10);
      w.free();
    }
  });
});
