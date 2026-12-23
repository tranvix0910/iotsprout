import { robotMass, twoWheelCar } from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import { initPhysics } from "./rapier";
import { createSession } from "./session";
import { attitude, telemetry } from "./telemetry";
import { World, type WorldPlugin } from "./world";
import { yaw } from "./math";
import type { WorldSpecInput } from "./worldSpec";

beforeAll(() => initPhysics());

const car = () => ({
  ...twoWheelCar(),
  sensors: [
    {
      part: "sonar1",
      kind: "sonar" as const,
      position: [0.11, 0.02, 0] as [number, number, number],
    },
    { part: "line1", kind: "line" as const, position: [0.1, -0.02, 0] as [number, number, number] },
  ],
});
// A wall 0.5 m in front of the sonar (the car spawns at the origin facing +x).
const walled: WorldSpecInput = {
  version: 1 as const,
  walls: [{ from: [0.61, -1], to: [0.61, 1], height: 0.2, thickness: 0.02 }],
};

describe("telemetry", () => {
  it("reports the chassis state, centre of mass, inputs and the sonar ray to the wall", () => {
    const w = new World(car(), walled);
    w.setInput("left", 0.3);
    w.run(200);
    const t = telemetry(w);
    expect(t.step).toBe(200);
    expect(t.hash).toBe(w.trajectoryHash);
    expect(t.inputs).toEqual({ left: 0.3 });
    expect(Math.abs(t.pitch)).toBeLessThan(2);
    // The robot's centre of mass sits where packages/robot computes it, moved with the chassis.
    const com = robotMass(twoWheelCar()).com;
    const p = w.chassis.translation();
    expect(Math.hypot(t.com[0] - p.x, t.com[2] - p.z)).toBeLessThan(
      Math.hypot(com[0], com[2]) + 0.01,
    );
    const sonar = t.sensors.find((s) => s.kind === "sonar")!;
    expect(sonar.hit).toBe(true);
    // From the sensor's x to the wall's near face (0.61 − 0.01 m).
    expect(sonar.range).toBeCloseTo(0.6 - sonar.from[0], 2);
    expect(t.sensors.find((s) => s.kind === "line")!.to[1]).toBeCloseTo(0, 3);
    expect(t.battery!.volts).toBeGreaterThan(5);
    w.free();
  });

  it("does not change the run: the same steps with and without telemetry give the same hash", () => {
    const a = new World(car(), walled);
    const b = new World(car(), walled);
    for (const w of [a, b]) w.setInput("left", 1);
    for (let i = 0; i < 300; i++) {
      a.step();
      b.step();
      if (i % 16 === 0) telemetry(b);
    }
    expect(b.trajectoryHash).toBe(a.trajectoryHash);
    a.free();
    b.free();
  });

  it("reports forces that force models put in world.forces", () => {
    const thrust: WorldPlugin = {
      name: "test-thrust",
      beforeStep(w) {
        w.forces.set("rotor1", { at: { x: 0, y: 0.1, z: 0 }, force: { x: 0, y: 2, z: 0 } });
      },
    };
    const w = new World(car(), { version: 1 }, { plugins: [thrust] });
    w.step();
    expect(telemetry(w).vectors).toEqual([{ id: "rotor1", at: [0, 0.1, 0], force: [0, 2, 0] }]);
    w.free();
  });

  it("reads attitude from a quaternion", () => {
    expect(attitude(yaw(90)).heading).toBeCloseTo(90);
    // 10° nose up: rotation about +z.
    const h = (10 * Math.PI) / 360;
    expect(attitude({ x: 0, y: 0, z: Math.sin(h), w: Math.cos(h) }).pitch).toBeCloseTo(10);
    // Right side (+z) down 5°: rotation about +x by −5°... a positive x rotation lifts +z.
    const r = (-5 * Math.PI) / 360;
    expect(attitude({ x: Math.sin(r), y: 0, z: 0, w: Math.cos(r) }).roll).toBeCloseTo(-5);
  });
});

describe("session replay", () => {
  it("replays inputs a bridge set during steps to the same trajectory hash", async () => {
    // Like the actuator bridge: firmware outputs become inputs inside beforeStep, after the
    // motor model has already read its inputs for this step.
    const firmware: WorldPlugin = {
      name: "fake-firmware",
      beforeStep(w) {
        w.setInput("left", w.steps < 250 ? 1 : -0.5);
        w.setInput("right", w.steps < 400 ? 0.7 : 0.1);
      },
    };
    const s = createSession({ robot: car(), world: walled, seed: 7 }, [firmware]);
    for (let i = 0; i < 600; i++) s.step();
    const r = await s.replay();
    expect(r.steps).toBe(600);
    expect(r.inputs).toBe(4);
    expect(r.replayHash).toBe(r.liveHash);
    s.free();
  });
});
