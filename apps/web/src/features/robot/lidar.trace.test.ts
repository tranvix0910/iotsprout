import { Checkpoints } from "@iotsprout/circuit";
import { grade } from "@iotsprout/grader";
import { prepareWorld, worldSandbox } from "@iotsprout/grader/world";
import { headingOf } from "@iotsprout/world";
import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { lidarProject } from "./advancedSamples";

it.skipIf(!process.env.TRACE)(
  "trace",
  async () => {
    await prepareWorld();
    const { lidarSketch } = await import("./advancedSketches");
    const p = lidarProject(lidarSketch({ slam: process.env.NOSLAM ? false : undefined }));
    if (process.env.SPIN)
      p.code = p.code.replace(
        "void loop() {",
        `void loop() { odometry(); drive(${process.env.SPIN}); static unsigned long d = 0;
  if (millis() - d > 500) { d = millis(); Serial.print("pose "); Serial.print(px, 2); Serial.print(" ");
  Serial.print(pz, 2); Serial.print(" "); Serial.println(degrees(theta), 0); }
  return; }
void loop2() {`,
      );
    const res = await fetch(new URL("/compile", process.env.COMPILER_URL), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: p.code, board: "arduino:avr:mega" }),
    });
    const { hex, log } = (await res.json()) as { hex: string; log: string };
    writeFileSync("/tmp/adv-log.txt", log);
    writeFileSync("/tmp/adv-code.ino", p.code);
    if (!hex) throw new Error(log);
    let serial = "";
    const trace: string[] = [];
    grade(
      p,
      hex,
      Checkpoints.parse({
        runMs: Number(process.env.TRACE_MS ?? 15000),
        rules: [{ type: "noCollision" }],
      }),
      {
        sandbox: (r, pr, cp, net) => {
          const sb = worldSandbox(r, pr, cp, net);
          r.onSerial((t) => {
            serial += t;
            if (t.includes("\n") && /pose[^\n]*$/.test(serial.slice(0, serial.lastIndexOf("\n")))) {
              const c = sb.world.chassis.translation();
              serial += `   TRUTH ${c.x.toFixed(2)} ${c.z.toFixed(2)} ${headingOf(sb.world.chassis.rotation()).toFixed(0)}\n`;
            }
          });
          return {
            ...sb,
            runFor(ms) {
              const before = sb.world.steps;
              sb.runFor(ms);
              if (Math.floor(sb.world.steps / 1000) !== Math.floor(before / 1000)) {
                const t = sb.world.chassis.translation();
                trace.push(
                  `${sb.world.steps} truth ${t.x.toFixed(2)} ${t.z.toFixed(2)} ${headingOf(sb.world.chassis.rotation()).toFixed(0)}`,
                );
              }
            },
          };
        },
      },
    );
    writeFileSync("/tmp/adv-trace.txt", [...trace, serial].join("\n"));
  },
  900_000,
);
