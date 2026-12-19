/**
 * The navigation starter projects (A4–A7, W8) run end to end: each sketch is compiled, runs on
 * the simulated Uno in lockstep with the physics, and the robot does its job in its sandbox.
 * Needs COMPILER_URL (docs/SETUP.md); skipped without it. The micromouse run is about 80
 * simulated seconds (about 3 minutes of wall time).
 */
import { modelBindings } from "@iotsprout/circuit";
import { SimulationHost, type FromWorker, type PhysicsTelemetry } from "@iotsprout/sim-core";
import { actuatorBridge, physicsFactory, PARK_WAYPOINTS, sensorBridge } from "@iotsprout/world";
import { describe, expect, it } from "vitest";
import { NAVIGATION_EXAMPLES } from "./navigationSamples";

const URL_ = process.env.COMPILER_URL;

async function run(id: string, ms: number, until?: (serial: string) => boolean) {
  const { project } = NAVIGATION_EXAMPLES.find((e) => e.id === id)!;
  const res = await fetch(new URL("/compile", URL_), {
    method: "POST",
    // A fresh connection: after a minutes-long run the server has closed the kept-alive one.
    headers: { "content-type": "application/json", connection: "close" },
    body: JSON.stringify({ code: project.code, board: "arduino:avr:uno" }),
  });
  const body = (await res.json()) as { ok: boolean; hex: string; log: string };
  expect(body.ok, body.log).toBe(true);
  let t = 0;
  const queue: (() => void)[] = [];
  const frames: PhysicsTelemetry[] = [];
  let serial = "";
  const host = new SimulationHost(
    (m: FromWorker) => {
      if (m.type === "error") throw new Error(m.message);
      if (m.type === "serial") serial += m.text;
      if (m.type === "poses" && m.telemetry) frames.push(m.telemetry);
    },
    { now: () => t, schedule: (fn) => queue.push(fn), budgetMs: 1e9 },
    physicsFactory([actuatorBridge(), sensorBridge]),
  );
  host.handle({ type: "load", hex: body.hex, board: "uno", models: modelBindings(project) });
  host.handle({ type: "robot", robot: project.robot, world: project.world, seed: 1 });
  await host.robotReady;
  for (let i = 0; i < ms / 16 && !until?.(serial); i++) {
    t += 16;
    queue.shift()?.();
  }
  return { frames, serial, project };
}

const floor = (f: PhysicsTelemetry): [number, number] => [f.position[0], f.position[2]];

describe.skipIf(!URL_)("navigation starter projects", () => {
  it(
    "the micromouse explores the seeded 16×16 maze and stops in the middle",
    { timeout: 900_000 },
    async () => {
      const { frames, serial } = await run("robot-micromouse", 150_000, (s) => s.includes("goal"));
      expect(serial).toContain("goal");
      // The goal is the 2 × 2 cells in the middle: 1.26 m to 1.62 m on both axes (18 cm cells).
      const [x, z] = floor(frames.at(-1)!);
      expect(x).toBeGreaterThan(1.26);
      expect(x).toBeLessThan(1.62);
      expect(z).toBeGreaterThan(1.26);
      expect(z).toBeLessThan(1.62);
    },
  );

  it("the odometry car stops within 5 cm of (1 m, 0.5 m left)", { timeout: 300_000 }, async () => {
    const { frames, serial } = await run("robot-odometry", 8000);
    expect(serial).toContain("arrived");
    const [x, z] = floor(frames.at(-1)!);
    expect(Math.hypot(x - 1, z + 0.5)).toBeLessThan(0.05);
  });

  it(
    "the follower keeps behind the walker as it moves and curves",
    { timeout: 300_000 },
    async () => {
      const { frames } = await run("robot-follower", 12_000);
      const [x, z] = floor(frames.at(-1)!);
      // The walker ends at (2.6, −1.1); the car follows it into the curve.
      expect(x).toBeGreaterThan(1.5);
      expect(z).toBeLessThan(-0.1);
    },
  );

  it("the GPS rover visits the three waypoints in order", { timeout: 300_000 }, async () => {
    const { frames } = await run("robot-gps", 30_000);
    let k = 0;
    for (const f of frames) {
      const [x, z] = floor(f);
      const wp = PARK_WAYPOINTS[k];
      if (wp && Math.hypot(x - wp[0], z - wp[1]) < 1) k++;
    }
    expect(k).toBe(PARK_WAYPOINTS.length);
  });

  it(
    "the rocker-bogie crosses the rock field into the finish zone",
    { timeout: 300_000 },
    async () => {
      const { frames } = await run("robot-rover", 9000);
      // Start at x = −1.3; the finish zone is x 0.55–0.85, |z| < 0.6.
      const inFinish = frames.some((f) => {
        const [x, z] = floor(f);
        return x > 0.55 && x < 0.85 && Math.abs(z) < 0.6;
      });
      expect(inFinish).toBe(true);
      // It stays upright over the rocks.
      for (const f of frames) expect(Math.abs(f.roll)).toBeLessThan(25);
    },
  );
});
