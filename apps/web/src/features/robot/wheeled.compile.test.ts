/**
 * The wheeled starter projects (T15.13) run end to end: each compiled sketch drives its robot in
 * its sandbox through the device models and both bridges, and the grader's world rules confirm
 * what the robot page promises. Needs COMPILER_URL (docs/SETUP.md); skipped without it.
 */
import { Checkpoints, needsWorld, type Project } from "@iotsprout/circuit";
import { grade } from "@iotsprout/grader";
import { prepareWorld, worldSandbox } from "@iotsprout/grader/world";
import { beforeAll, describe, expect, it } from "vitest";
import { WHEELED_EXAMPLES } from "./wheeledSamples";

const URL_ = process.env.COMPILER_URL;

async function compile(code: string) {
  const res = await fetch(new URL("/compile", URL_), {
    method: "POST",
    headers: { "content-type": "application/json", connection: "close" },
    body: JSON.stringify({ code, board: "arduino:avr:uno" }),
  });
  const body = (await res.json()) as { ok: boolean; hex: string; log: string };
  expect(body.ok, body.log).toBe(true);
  return body.hex;
}

/** What each starter must do in its own sandbox, as world rules. */
const EXPECT: Record<string, { runMs: number; rules: unknown[]; serial?: string[] }> = {
  "robot-square": {
    runMs: 10_000,
    // Four sides of ~0.5 m and four ~90° turns bring it back near where it started.
    rules: [{ type: "reachZone", zone: "start", stay: true }],
    serial: ["side 4", "done"],
  },
  "robot-4wd": {
    runMs: 5000,
    rules: [
      { type: "reachZone", zone: "pad" },
      { type: "maxTilt", maxDeg: 10 },
    ],
    serial: ["spin left", "stop"],
  },
  "robot-pid-line": {
    runMs: 20_000,
    rules: [
      { type: "followLine", point: [0.1, 0], tolerance: 0.03, minShare: 0.8, minDistance: 3 },
      { type: "reachZone", zone: "finish" },
    ],
  },
  "robot-scanner": {
    runMs: 30_000,
    rules: [
      { type: "noCollision" },
      { type: "coverage", zone: "room", radius: 0.15, minShare: 0.15 },
    ],
  },
  "robot-wall": {
    runMs: 9000,
    rules: [
      { type: "noCollision" },
      { type: "reachZone", zone: "corner" },
      { type: "reachZone", zone: "finish" },
    ],
  },
  "robot-vacuum": {
    runMs: 60_000,
    rules: [
      { type: "coverage", zone: "floor", minShare: 0.25 },
      { type: "maxTilt", maxDeg: 20 },
    ],
    serial: ["bump", "cliff"],
  },
  "robot-agv": {
    runMs: 15_000,
    rules: [
      { type: "followLine", point: [0.13, 0], tolerance: 0.03, minShare: 0.85, minDistance: 4 },
      { type: "reachZone", zone: "C" },
    ],
    serial: ["TAG A1A1A1A1", "TAG B2B2B2B2", "TAG C3C3C3C3"],
  },
};

describe.skipIf(!URL_)("wheeled starter projects", { timeout: 300_000 }, () => {
  beforeAll(() => prepareWorld());

  it("every starter has an expectation", () => {
    expect(WHEELED_EXAMPLES.map((e) => e.id).sort()).toEqual(Object.keys(EXPECT).sort());
  });

  for (const e of WHEELED_EXAMPLES)
    it(`${e.id} does what its page says`, async () => {
      const x = EXPECT[e.id]!;
      const hex = await compile(e.project.code);
      const cp = Checkpoints.parse({
        runMs: x.runMs,
        rules: [...x.rules, ...(x.serial ?? []).map((text) => ({ type: "serialContains", text }))],
      });
      expect(needsWorld(cp)).toBe(true);
      const r = grade(e.project as Project, hex, cp, { sandbox: worldSandbox });
      expect(
        r.results.filter((y) => !y.passed).map((y) => `${y.description}: ${y.reason}`),
      ).toEqual([]);
    });
});
