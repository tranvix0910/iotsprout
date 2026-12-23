/**
 * The competition starters run end to end (T15.25): the compiled sketch reads the HC-SR04 and
 * the line sensors the sensor bridge feeds, drives the L298N, and the world rules score the
 * bout or the lap as the leaderboard will. Needs COMPILER_URL (docs/SETUP.md).
 */
import { Checkpoints, type Project } from "@iotsprout/circuit";
import { grade } from "@iotsprout/grader";
import { prepareWorld, worldSandbox } from "@iotsprout/grader/world";
import { sumoRing } from "@iotsprout/world/spec";
import { describe, expect, it } from "vitest";
import { OFFICIAL } from "../competitions/official";
import { raceProject, sumoProject } from "./competitionSamples";
import { raceSketch, sumoSketch } from "./competitionSketches";

const URL_ = process.env.COMPILER_URL;

async function compile(code: string, board = "arduino:avr:uno") {
  const res = await fetch(new URL("/compile", URL_), {
    method: "POST",
    headers: { "content-type": "application/json", connection: "close" },
    body: JSON.stringify({ code, board }),
  });
  const body = (await res.json()) as { ok: boolean; hex?: string; log: string };
  expect(body.ok, body.log).toBe(true);
  return body.hex!;
}

async function run(project: Project, runMs: number, rules: unknown[]) {
  await prepareWorld();
  const hex = await compile(
    project.code,
    project.board === "arduino-nano" ? "arduino:avr:nano" : "arduino:avr:uno",
  );
  const r = grade(project, hex, Checkpoints.parse({ runMs, rules }), { sandbox: worldSandbox });
  return Object.fromEntries(r.results.map((x) => [x.rule.type, x]));
}

const SUMO_RULES = [
  { type: "pushOut", object: "opponent", zone: "ring", maxMs: 20000 },
  { type: "stayInZone", zone: "ring" },
];

describe.skipIf(!URL_)("competition starters", { timeout: 600_000 }, () => {
  it("W14: the sumo starter pushes the hunter out and stays in the ring", async () => {
    const r = await run(sumoProject(), 20000, SUMO_RULES);
    expect(r.pushOut!.passed, r.pushOut!.reason).toBe(true);
    expect(r.stayInZone!.passed, r.stayInZone!.reason).toBe(true);
    expect(r.pushOut!.value).toBeGreaterThan(3000);
  });

  it("W14: against a passive opponent it wins too, sooner", async () => {
    const r = await run(
      { ...sumoProject(), world: sumoRing("passive") } as Project,
      20000,
      SUMO_RULES,
    );
    expect(r.pushOut!.passed, r.pushOut!.reason).toBe(true);
    expect(r.stayInZone!.passed, r.stayInZone!.reason).toBe(true);
  });

  it("W14: without the edge check the robot drives itself out", async () => {
    const code = sumoSketch().replace("if (edge != 2 &&", "if (false && edge != 2 &&");
    // 30 s: it pushes the hunter out near the end of 20 s and follows it over the edge later.
    const r = await run(sumoProject(code), 30000, SUMO_RULES);
    expect(r.stayInZone!.passed, `${r.stayInZone!.reason} | ${r.pushOut!.reason}`).toBe(false);
  });

  it("line race: the starter laps the loop through the start gate and the half-way zone", async () => {
    const r = await run(raceProject(), 30000, [
      { type: "lapTime", start: "start", zones: ["half"], finish: "finish", maxMs: 30000 },
    ]);
    expect(r.lapTime!.passed, r.lapTime!.reason).toBe(true);
    expect(r.lapTime!.value).toBeGreaterThan(5000);
  });

  it("line race: steering the wrong way never finishes", async () => {
    const code = raceSketch().replace(
      "drive(base + turn, base - turn)",
      "drive(base - turn, base + turn)",
    );
    const r = await run(raceProject(code), 15000, [
      { type: "lapTime", start: "start", zones: ["half"], finish: "finish" },
    ]);
    expect(r.lapTime!.passed).toBe(false);
  });

  it("every official competition grades its own starter as accepted, with a time", async () => {
    for (const [id, o] of Object.entries(OFFICIAL)) {
      await prepareWorld();
      const p = o.project();
      const hex = await compile(
        p.code,
        p.board === "arduino-nano" ? "arduino:avr:nano" : "arduino:avr:uno",
      );
      const r = grade(p, hex, o.checkpoints, { sandbox: worldSandbox });
      expect(r.passed, `${id}: ${JSON.stringify(r.results.map((x) => x.reason))}`).toBe(true);
      expect(r.results.find((x) => x.rule.type === o.score)?.value, id).toBeGreaterThan(0);
    }
  });
});
