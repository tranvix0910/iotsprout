import { it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseCheckpoints, needsWorld } from "@iotsprout/circuit";
import { grade } from "@iotsprout/grader";
import { prepareWorld, worldSandbox } from "@iotsprout/grader/world";
const ROOT = join(process.cwd(), "../../content/courses/legged-robots");
async function compile(code: string) { const r = await fetch("http://127.0.0.1:8010/compile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, board: "arduino:avr:uno" }) }); return (await r.json() as any).hex as string; }
it("g", async () => {
  await prepareWorld();
  for (const lesson of readdirSync(ROOT).sort().filter((l) => l.includes(process.env.ONLY ?? ""))) {
    const cp = parseCheckpoints(JSON.parse(readFileSync(join(ROOT, lesson, "checkpoints.json"), "utf8")));
    const items: [string, any][] = [["solution", JSON.parse(readFileSync(join(ROOT, lesson, "solution.json"), "utf8"))], ["start", JSON.parse(readFileSync(join(ROOT, lesson, "start.json"), "utf8"))]];
    for (const v of readdirSync(join(ROOT, lesson, "variants"))) items.push([v, JSON.parse(readFileSync(join(ROOT, lesson, "variants", v), "utf8")).project]);
    for (const [name, p] of items) {
      const r = grade(p, await compile(p.code), cp, needsWorld(cp) ? { sandbox: worldSandbox } : {});
      console.log("G", lesson, name, r.passed ? "PASS" : "FAIL", r.results.map((x) => `${x.passed ? "+" : "-"}[${x.rule.label}] ${x.reason}`).join(" | "));
    }
  }
}, 900000);
