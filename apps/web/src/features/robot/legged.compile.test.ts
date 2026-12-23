/**
 * The legged starter projects run end to end (T15.16): the compiled sketch writes the PCA9685
 * (or Servo.h pins, or the L298N), the actuator bridge turns that into servo pulses or a motor
 * duty, and the robot walks in its sandbox. Needs COMPILER_URL (docs/SETUP.md).
 */
import { modelBindings } from "@iotsprout/circuit";
import { SimulationHost, type FromWorker, type PhysicsTelemetry } from "@iotsprout/sim-core";
import { actuatorBridge, physicsFactory, sensorBridge } from "@iotsprout/world";
import { describe, expect, it } from "vitest";
import { LEGGED_EXAMPLES } from "./leggedSamples";

const URL_ = process.env.COMPILER_URL;

async function run(id: string, ms: number) {
  const { project } = LEGGED_EXAMPLES.find((e) => e.id === id)!;
  const res = await fetch(new URL("/compile", URL_), {
    method: "POST",
    headers: { "content-type": "application/json", connection: "close" },
    body: JSON.stringify({ code: project.code, board: "arduino:avr:uno" }),
  });
  const body = (await res.json()) as { ok: boolean; hex?: string; log: string };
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
  for (let i = 0; i < ms / 16; i++) {
    t += 16;
    queue.shift()?.();
  }
  const start = frames[0]!.position;
  const end = frames.at(-1)!;
  const tilt = Math.max(
    ...frames
      .filter((f) => f.step > 1500)
      .map((f) => Math.max(Math.abs(f.pitch), Math.abs(f.roll))),
  );
  return { serial, start, end, tilt, frames };
}

describe.skipIf(!URL_)("legged starter projects", { timeout: 300_000 }, () => {
  it("the quadruped's sketch walks it 1 m with the crawl gait", async () => {
    const r = await run("robot-quadruped", 17_000);
    expect(r.serial).toContain("walking");
    expect(r.end.position[0] - r.start[0]).toBeGreaterThan(1);
    expect(Math.abs(r.end.position[2] - r.start[2])).toBeLessThan(0.2);
    expect(r.tilt).toBeLessThan(10);
    // The PCA9685 runs at 50 Hz: a 90° servo gets about 1472 µs.
    expect(r.end.inputs["pca1:0"]).toBeGreaterThan(900);
    expect(r.end.inputs["pca1:0"]).toBeLessThan(2100);
  });

  it("the hexapod's sketch walks it 1 m with the tripod gait", async () => {
    const r = await run("robot-hexapod", 10_000);
    expect(r.end.position[0] - r.start[0]).toBeGreaterThan(1);
    expect(r.tilt).toBeLessThan(8);
  });

  it("the robot dog trots forward with its body level", async () => {
    const r = await run("robot-dog", 10_000);
    expect(r.end.position[0] - r.start[0]).toBeGreaterThan(1);
    expect(r.tilt).toBeLessThan(10);
  });

  it("the Otto biped walks forward with its gait table", async () => {
    const r = await run("robot-otto", 14_000);
    // About 2–3 cm per 1 s step cycle after the 1 s stand (packages/world legged.test.ts).
    expect(r.end.position[0] - r.start[0]).toBeGreaterThan(0.2);
    // The biped rocks from foot to foot on purpose (±20° at the ankles); it must not fall.
    expect(r.tilt).toBeLessThan(30);
    expect(Math.min(...r.frames.map((f) => f.position[1]))).toBeGreaterThan(0.05);
  });

  it("the humanoid stands on one foot, then steps forward without falling", async () => {
    const r = await run("robot-humanoid", 60_000);
    expect(r.serial).toContain("on one foot");
    expect(r.serial).toContain("step");
    // About 9 cm per two-step cycle of 10.4 s after the 4 s stand-and-balance (measured 0.5 m).
    expect(r.end.position[0] - r.start[0]).toBeGreaterThan(0.3);
    expect(r.tilt).toBeLessThan(15);
    expect(Math.min(...r.frames.map((f) => f.position[1]))).toBeGreaterThan(0.15);
  });

  it("the Jansen walker walks on one motor", async () => {
    const r = await run("robot-jansen", 5_000);
    expect(r.end.position[0] - r.start[0]).toBeGreaterThan(0.5);
    expect(r.end.inputs["l298n1:A"]).toBeGreaterThan(0.5);
  });
});
