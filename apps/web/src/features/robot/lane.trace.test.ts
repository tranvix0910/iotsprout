// A manual trace for tuning the A9 sketch: TRACE=1 COMPILER_URL=... vitest run lane.trace
import { Checkpoints } from "@iotsprout/circuit";
import { grade } from "@iotsprout/grader";
import { prepareWorld, worldSandbox } from "@iotsprout/grader/world";
import { headingOf } from "@iotsprout/world";
import { laneLoopCentre } from "@iotsprout/world/spec";
import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { laneProject } from "./advancedSamples";
import { laneSketch } from "./advancedSketches";

it.skipIf(!process.env.TRACE)(
  "lane trace",
  async () => {
    await prepareWorld();
    const p = laneProject(laneSketch(process.env.OPTS ? JSON.parse(process.env.OPTS) : {}));
    const res = await fetch(new URL("/compile", process.env.COMPILER_URL), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: p.code, board: "arduino:avr:uno" }),
    });
    const { hex, log } = (await res.json()) as { hex: string; log: string };
    if (!hex) throw new Error(log);
    let serial = "";
    const trace: string[] = [];
    const r = grade(
      p,
      hex,
      Checkpoints.parse({
        runMs: Number(process.env.TRACE_MS ?? 20000),
        rules: [
          {
            type: "pathError",
            path: [...laneLoopCentre(), laneLoopCentre()[0]!],
            maxMean: 0.05,
            maxError: 0.12,
            minDistance: 6,
          },
          { type: "noCollision" },
        ],
      }),
      {
        sandbox: (r, pr, cp, net, pub) => {
          const sb = worldSandbox(r, pr, cp, net, pub);
          r.onSerial((t) => (serial += t));
          return {
            ...sb,
            runFor(ms) {
              const before = sb.world.steps;
              sb.runFor(ms);
              if (Math.floor(sb.world.steps / 500) !== Math.floor(before / 500)) {
                const t = sb.world.chassis.translation();
                trace.push(
                  `${sb.world.steps} ${t.x.toFixed(2)} ${t.z.toFixed(2)} ${headingOf(sb.world.chassis.rotation()).toFixed(0)}`,
                );
              }
            },
          };
        },
      },
    );
    writeFileSync(
      "/tmp/lane-trace.txt",
      [...trace, serial, JSON.stringify(r.results.map((x) => x.reason))].join("\n"),
    );
  },
  900_000,
);
