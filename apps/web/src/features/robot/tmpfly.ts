import { modelBindings } from "@iotsprout/circuit";
import { SimulationHost, type FromWorker, type PhysicsTelemetry } from "@iotsprout/sim-core";
import { actuatorBridge, physicsFactory, sensorBridge } from "@iotsprout/world";
import { DRONE_EXAMPLES } from "./droneSamples";
export async function flyDrone(code: string, id: string, ms: number) {
  const { project } = DRONE_EXAMPLES.find((e) => e.id === id)!;
  const res = await fetch("http://127.0.0.1:8963/compile", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, board: "arduino:avr:nano" }),
  });
  const body = (await res.json()) as { ok: boolean; hex?: string; log: string };
  if (!body.ok) throw new Error(body.log);
  let t = 0;
  const queue: (() => void)[] = [];
  const frames: PhysicsTelemetry[] = [];
  let serial = "";
  const host = new SimulationHost(
    (m: FromWorker) => {
      if (m.type === "serial") serial += m.text;
      if (m.type === "poses" && m.telemetry) frames.push(m.telemetry);
    },
    { now: () => t, schedule: (fn) => queue.push(fn), budgetMs: 1e9 },
    physicsFactory([actuatorBridge(), sensorBridge]),
  );
  host.handle({ type: "load", hex: body.hex, board: "nano", models: modelBindings(project) });
  host.handle({ type: "robot", robot: project.robot, world: project.world, seed: 1 });
  await host.robotReady;
  for (let i = 0; i < ms / 16; i++) {
    t += 16;
    queue.shift()?.();
  }
  return {
    serial,
    frames,
    tilt: frames.map((f) => Math.max(Math.abs(f.pitch), Math.abs(f.roll))),
    end: frames.at(-1)!,
  };
}
