/**
 * The sample robot project runs end to end: the compiled sketch drives the 2WD car through the
 * L298N and actuator bridge, the HC-SR04 reads the walls through the sensor bridge, and the car
 * turns away before it touches one. Needs COMPILER_URL (docs/SETUP.md); skipped without it.
 */
import { modelBindings } from "@iotsprout/circuit";
import { SimulationHost, type FromWorker, type PhysicsTelemetry } from "@iotsprout/sim-core";
import { actuatorBridge, physicsFactory, sensorBridge } from "@iotsprout/world";
import { describe, expect, it } from "vitest";
import { ROBOT_EXAMPLES } from "./samples";

const URL_ = process.env.COMPILER_URL;

describe.skipIf(!URL_)("sample robot projects", { timeout: 120_000 }, () => {
  it("the obstacle avoider drives, sees the wall and turns before touching it", async () => {
    const { project } = ROBOT_EXAMPLES[0]!;
    const res = await fetch(new URL("/compile", URL_), {
      method: "POST",
      headers: { "content-type": "application/json" },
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
    for (let i = 0; i < 10_000 / 16; i++) {
      t += 16;
      queue.shift()?.();
    }
    const last = frames.at(-1)!;
    expect(last.step).toBeGreaterThan(9000);
    // It moved, it turned, and it never left the 2 m room (walls at ±1 m).
    const xs = frames.map((f) => f.position[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.5);
    const headings = new Set(frames.map((f) => Math.round(f.heading / 30)));
    expect(headings.size).toBeGreaterThan(3);
    for (const f of frames) {
      expect(Math.abs(f.position[0])).toBeLessThan(0.98);
      expect(Math.abs(f.position[2])).toBeLessThan(0.98);
    }
    // The sketch printed sonar readings that went below the 25 cm threshold at least once.
    const cm = serial.trim().split(/\r?\n/).map(Number);
    expect(Math.min(...cm)).toBeLessThan(25);
    expect(last.inputs["l298n1:A"]).toBeDefined();
  });
});
