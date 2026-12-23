/**
 * The special robot starter projects (T15.33) run end to end: each compiled sketch drives its
 * robot in its sandbox through the device models and both bridges, and the grader's world
 * rules confirm what the robot page promises. Needs COMPILER_URL (docs/SETUP.md).
 */
import { Checkpoints, needsWorld, type Project } from "@iotsprout/circuit";
import { grade } from "@iotsprout/grader";
import { prepareWorld, worldSandbox } from "@iotsprout/grader/world";
import { EXO_LEVEL } from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import { SPECIAL_ROBOT_EXAMPLES } from "./specialRobotSamples";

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
export const SPECIAL_EXPECT: Record<
  string,
  { runMs: number; rules: unknown[]; serial?: string[] }
> = {
  "robot-wall-climber": {
    runMs: 9000,
    // The nose reaches 1 m (the chassis centre, 0.1 m lower, about 0.9 m) and holds there.
    rules: [{ type: "holdAltitude", altitude: 0.9, tolerance: 0.05, fromMs: 7000 }],
    serial: ["suction on", "top"],
  },
  "robot-cable-climber": {
    runMs: 6000,
    rules: [{ type: "holdAltitude", altitude: 1.5, tolerance: 0.04, fromMs: 4500 }],
    serial: ["climbing", "top"],
  },
  "robot-sphere": {
    runMs: 8000,
    // The shell keeps rocking by about a centimetre (no rolling resistance), so the rule is
    // "ends in the target zone", not stopAt's 1 cm/s stillness.
    rules: [{ type: "reachZone", zone: "target", stay: true }],
    serial: ["stopped"],
  },
  "robot-snake": {
    runMs: 12_000,
    rules: [{ type: "reachZone", zone: "finish" }],
    serial: ["slither"],
  },
  "robot-exoskeleton": {
    runMs: 7000,
    rules: [{ type: "servoAngle", joint: "elbow", angle: EXO_LEVEL, tolerance: 15, afterMs: 6500 }],
    serial: ["assist"],
  },
  "robot-prosthetic-hand": {
    runMs: 6000,
    rules: [
      { type: "objectInZone", object: "ball", zone: "palm" },
      // The fingers stop on the ball at about 165°; closing all the way (180°) crushes it.
      { type: "servoAngle", joint: "index", angle: 165, tolerance: 7 },
    ],
    serial: ["gripped"],
  },
};

describe.skipIf(!URL_)("special robot starter projects", { timeout: 300_000 }, () => {
  beforeAll(() => prepareWorld());

  it("every starter has an expectation", () => {
    expect(SPECIAL_ROBOT_EXAMPLES.map((e) => e.id).sort()).toEqual(
      Object.keys(SPECIAL_EXPECT).sort(),
    );
  });

  for (const e of SPECIAL_ROBOT_EXAMPLES)
    it(`${e.id} does what its page says`, async () => {
      const x = SPECIAL_EXPECT[e.id]!;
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
