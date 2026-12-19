import { modelBindings } from "@iotsprout/circuit";
import { SimulationHost, type FromWorker, type PhysicsTelemetry } from "@iotsprout/sim-core";
import { actuatorBridge, physicsFactory, sensorBridge } from "@iotsprout/world";
import { it } from "vitest";
import { NAVIGATION_EXAMPLES } from "./navigationSamples";
const log = (s: string) => process.stderr.write(s + "\n");
const ID = process.env.EX!, MS = Number(process.env.MS ?? 20000);
it("run", { timeout: 600000 }, async () => {
  const { project } = NAVIGATION_EXAMPLES.find((e) => e.id === ID)!;
  const res = await fetch("http://127.0.0.1:8097/compile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: project.code, board: "arduino:avr:uno" }) });
  const body = (await res.json()) as { ok: boolean; hex: string; log: string };
  if (!body.ok) { log(body.log); throw new Error("compile"); }
  let t = 0; const queue: (() => void)[] = []; const frames: PhysicsTelemetry[] = []; let serial = "";
  const host = new SimulationHost((m: FromWorker) => {
    if (m.type === "error") throw new Error(m.message);
    if (m.type === "serial") { serial += m.text; if (m.text.includes("\n") && process.env.POSE) { const f = frames.at(-1); if (f) log(`   [true x ${(f.position[0]/0.18-0.5).toFixed(2)} y ${(f.position[2]/0.18-0.5).toFixed(2)} hdg ${f.heading.toFixed(0)}] ${serial.trim().split("\n").at(-1)}`); } }
    if (m.type === "poses" && m.telemetry) frames.push(m.telemetry);
  }, { now: () => t, schedule: (fn) => queue.push(fn), budgetMs: 1e9 }, physicsFactory([actuatorBridge(), sensorBridge]));
  host.handle({ type: "load", hex: body.hex, board: "uno", models: modelBindings(project) });
  host.handle({ type: "robot", robot: project.robot, world: project.world, seed: 1 });
  await host.robotReady;
  const t0 = performance.now();
  for (let i = 0; i < MS / 16; i++) { t += 16; queue.shift()?.(); if (i % 125 === 0) { const f = frames.at(-1); if (f) log(`t ${(f.step/1000).toFixed(1)} x ${f.position[0].toFixed(3)} z ${f.position[2].toFixed(3)} hdg ${f.heading.toFixed(0)}`); } }
  log(`wall ${(performance.now()-t0).toFixed(0)} ms`);
  log(serial.slice(-300));
});
