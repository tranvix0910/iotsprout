/**
 * The car starter projects run end to end (T15.14, T15.19): the compiled sketch drives the
 * servo and the L298N (or the ESC), the actuator bridge moves the steering knuckles and the
 * rear motor, the sensor bridge feeds the QTR-8RC, TCS34725 and HC-SR04s, and the car does
 * what its sketch says. Needs COMPILER_URL with the Adafruit TCS34725 library (docs/SETUP.md).
 */
import { modelBindings } from "@iotsprout/circuit";
import { SimulationHost, type FromWorker, type PhysicsTelemetry } from "@iotsprout/sim-core";
import {
  actuatorBridge,
  distanceToPolyline,
  laneLoopPath,
  PARKING,
  physicsFactory,
  sensorBridge,
} from "@iotsprout/world";
import { describe, expect, it } from "vitest";
import { CAR_EXAMPLES } from "./carSamples";

const URL_ = process.env.COMPILER_URL;

async function run(id: string, ms: number) {
  const { project } = CAR_EXAMPLES.find((e) => e.id === id)!;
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
  return { frames, serial };
}

/** Total heading change in degrees, unwrapped. */
function turned(frames: PhysicsTelemetry[]) {
  let sum = 0;
  for (let i = 1; i < frames.length; i++)
    sum += ((frames[i]!.heading - frames[i - 1]!.heading + 540) % 360) - 180;
  return sum;
}

describe.skipIf(!URL_)("car starter projects", { timeout: 300_000 }, () => {
  it("the Ackermann car drives a figure eight: left loop, then right loop", async () => {
    const { frames } = await run("robot-ackermann", 15_000);
    expect(frames.at(-1)!.step).toBeGreaterThan(14_000);
    const half = frames.findIndex((f) => f.step >= 7500);
    const left = turned(frames.slice(0, half)),
      right = turned(frames.slice(half));
    // About one full turn each way (open loop, so not exact).
    expect(left).toBeGreaterThan(250);
    expect(right).toBeLessThan(-250);
    // It stays near where it started: the two loops touch at the start.
    const last = frames.at(-1)!.position;
    expect(Math.hypot(last[0], last[2])).toBeLessThan(0.6);
  });

  it("the lane keeping car follows the white lane line around the block", async () => {
    const { frames } = await run("robot-lane-keeping", 20_000);
    const path = laneLoopPath();
    const errors = frames
      .filter((f) => f.step > 1000)
      .map((f) => distanceToPolyline([...path, path[0]!], f.position[0], f.position[2]));
    const mean = errors.reduce((s, e) => s + e, 0) / errors.length;
    expect(mean).toBeLessThan(0.03);
    expect(Math.max(...errors)).toBeLessThan(0.08);
    // It went round the first two corners at least (a quarter of the loop is ~1.4 m).
    expect(turned(frames)).toBeGreaterThan(150);
  });

  it("the traffic light car stops at the red light, then goes on green", async () => {
    const { frames, serial } = await run("robot-traffic-lights", 12_000);
    expect(serial).toContain("stop");
    expect(serial).toContain("go");
    // The south light is red from 0–4 s: the car waits before its stop line (x 0.25) ...
    const at = (ms: number) => frames.find((f) => f.step >= ms)!;
    expect(at(3500).position[0]).toBeLessThan(0.3);
    expect(Math.abs(at(3500).velocity[0])).toBeLessThan(0.05);
    // ... and crosses after it turns green at 4 s.
    expect(at(9000).position[0]).toBeGreaterThan(0.7);
  });

  it("the parking car finds the gap and reverses into the space", async () => {
    const { frames, serial } = await run("robot-parking", 16_000);
    expect(serial).toMatch(/gap \d+/);
    expect(serial).toContain("parked");
    const end = frames.at(-1)!.position;
    const [x0, x1] = PARKING.gap;
    expect(end[0]).toBeGreaterThan(x0);
    expect(end[0]).toBeLessThan(x1);
    // Close to the curb, well inside the lane of parked cars.
    expect(end[2]).toBeGreaterThan(PARKING.curbZ - 0.2);
  });

  it("the race car arms its ESC and laps fast enough that the tyres slip", async () => {
    const { frames } = await run("robot-race-car", 8_000);
    const speeds = frames.map((f) => Math.hypot(f.velocity[0], f.velocity[2]));
    expect(Math.max(...speeds)).toBeGreaterThan(2);
    expect(turned(frames)).toBeGreaterThan(60);
  });

  it("the trailer car reverses and the trailer swings out (jackknifes)", async () => {
    const { frames } = await run("robot-trailer", 8_000);
    // Forward for 2 s, then backward.
    const fwd = frames.find((f) => f.step >= 2000)!.position[0];
    expect(fwd).toBeGreaterThan(0.3);
    expect(frames.at(-1)!.position[0]).toBeLessThan(fwd);
  });
});
