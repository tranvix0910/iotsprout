/**
 * The boat and underwater starter projects (S1–S6) run end to end: each sketch is compiled, runs
 * on the simulated Uno in lockstep with the physics, and the robot does its job in its water
 * sandbox. Needs COMPILER_URL (docs/SETUP.md); skipped without it.
 */
import { modelBindings } from "@iotsprout/circuit";
import { SimulationHost, type FromWorker, type PhysicsTelemetry } from "@iotsprout/sim-core";
import { LAKE_BUOYS, actuatorBridge, physicsFactory, sensorBridge } from "@iotsprout/world";
import { describe, expect, it } from "vitest";
import { WATER_EXAMPLES } from "./waterSamples";

const URL_ = process.env.COMPILER_URL;

async function run(id: string, ms: number) {
  const { project } = WATER_EXAMPLES.find((e) => e.id === id)!;
  const res = await fetch(new URL("/compile", URL_), {
    method: "POST",
    headers: { "content-type": "application/json", connection: "close" },
    body: JSON.stringify({ code: project.code, board: "arduino:avr:uno" }),
  });
  const body = (await res.json()) as { ok: boolean; hex: string; log: string };
  expect(body.ok, body.log).toBe(true);
  let t = 0;
  const queue: (() => void)[] = [];
  const frames: PhysicsTelemetry[] = [];
  const host = new SimulationHost(
    (m: FromWorker) => {
      if (m.type === "error") throw new Error(m.message);
      if (m.type === "poses" && m.telemetry) frames.push(m.telemetry);
    },
    { now: () => t, schedule: (fn) => queue.push(fn), budgetMs: 1e9 },
    physicsFactory([actuatorBridge(), sensorBridge]),
  );
  host.handle({ type: "load", hex: body.hex, board: "uno", models: modelBindings(project) });
  host.handle({ type: "robot", robot: project.robot, world: project.world, seed: 1 });
  await host.robotReady;
  for (let i = 0; i < ms / 16; i++) {
    t += 16;
    queue.shift()?.();
  }
  const level = (project.world.water?.level ?? 0) as number;
  return { frames, level };
}

const at = (f: PhysicsTelemetry) => ({ x: f.position[0], y: f.position[1], z: f.position[2] });

describe.skipIf(!URL_)("boat and underwater starter projects", () => {
  it(
    "the twin boat crosses the pool to the finish buoy and stays afloat",
    { timeout: 300_000 },
    async () => {
      const { frames, level } = await run("robot-twin-boat", 6000);
      expect(frames.some((f) => Math.hypot(at(f).x - 1.2, at(f).z) < 0.35)).toBe(true);
      for (const f of frames) expect(at(f).y).toBeGreaterThan(level - 0.05);
    },
  );

  it("the rudder boat turns left round the buoy", { timeout: 300_000 }, async () => {
    const { frames } = await run("robot-rudder-boat", 6000);
    expect(frames.some((f) => Math.hypot(at(f).x - 0.6, at(f).z + 1) < 0.3)).toBe(true);
  });

  it(
    "the GPS boat visits the three buoys in order against the current",
    { timeout: 600_000 },
    async () => {
      const { frames, level } = await run("robot-gps-boat", 60_000);
      let k = 0;
      for (const f of frames) {
        const b = LAKE_BUOYS[k];
        if (b && Math.hypot(at(f).x - b[0], at(f).z - b[1]) < 1.5) k++;
      }
      expect(k).toBe(LAKE_BUOYS.length);
      for (const f of frames) expect(at(f).y).toBeGreaterThan(level - 0.05);
    },
  );

  it("the sailboat tacks to the windward buoy 12 m upwind", { timeout: 600_000 }, async () => {
    const { frames, level } = await run("robot-sailboat", 45_000);
    expect(frames.some((f) => Math.hypot(at(f).x, at(f).z + 6) < 2.5)).toBe(true);
    for (const f of frames) {
      expect(at(f).y).toBeGreaterThan(level - 0.05);
      expect(Math.abs(f.roll)).toBeLessThan(75);
    }
  });

  it("the ROV dives and holds 1 m depth within 5 cm", { timeout: 600_000 }, async () => {
    const { frames, level } = await run("robot-rov", 25_000);
    const late = frames.filter((f) => f.step >= 12_000);
    expect(late.length).toBeGreaterThan(100);
    for (const f of late) expect(Math.abs(level - at(f).y - 1)).toBeLessThan(0.05);
  });

  it("the fish swims across the tank", { timeout: 300_000 }, async () => {
    const { frames } = await run("robot-fish", 12_000);
    expect(frames.some((f) => Math.hypot(at(f).x + 0.2, at(f).z) < 0.3)).toBe(true);
  });
});
