/**
 * The arm and machine starter projects (T15.17) run end to end: each compiled sketch drives its
 * robot in its sandbox through the device models and both bridges, and the grader's world
 * rules confirm what the robot page promises. Needs COMPILER_URL (docs/SETUP.md).
 */
import { Checkpoints, needsWorld, type Project } from "@iotsprout/circuit";
import { grade } from "@iotsprout/grader";
import { prepareWorld, worldSandbox } from "@iotsprout/grader/world";
import { ARM2, CNC, ik2, PLOTTER, PRINTER } from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import { DELTA_CIRCLE, MACHINE_EXAMPLES } from "./machineSamples";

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

const LAST_SHOULDER = (ik2(ARM2.upper, ARM2.fore, 0.18, -0.02)![0] * 180) / Math.PI;
const [px, pz] = PLOTTER.tip;
const mm = (x: number, z: number): [number, number] => [px + x / 1000, pz + z / 1000];
const [cx, cz] = CNC.tip;
const cm = (x: number, z: number): [number, number] => [cx + x / 1000, cz + z / 1000];
const [qx, qz] = PRINTER.tip;
const pm = (x: number, z: number): [number, number] => [qx + x / 1000, qz + z / 1000];

/** What each starter must do in its own sandbox, as world rules. */
export const MACHINE_EXPECT: Record<
  string,
  { runMs: number; rules: unknown[]; serial?: string[] }
> = {
  "robot-pan-tilt": {
    runMs: 5000,
    // The dot traces a 200 mm square on the wall's face at x 1 m: seen from above, the line
    // x = 1 from z −0.1 to 0.1 (the vertical sides fold onto the same top-view points).
    rules: [
      {
        type: "drawingMatches",
        tool: "laser",
        target: [
          [1, 0.1],
          [1, -0.1],
        ],
        tolerance: 0.01,
        // Only the dots on the wall, from 0.1 m to 0.3 m up.
        minHeight: 0.08,
      },
    ],
    serial: ["side 4"],
  },
  "robot-arm-2dof": {
    runMs: 5000,
    // The last point (180, −20): the shoulder servo is at θ1 (its rest angle 90 is θ1 = 90°),
    // and servoAngle reads the servo angle.
    rules: [{ type: "servoAngle", joint: "shoulder", angle: LAST_SHOULDER, tolerance: 3 }],
    serial: ["point 1", "point 2", "point 3"],
  },
  "robot-arm": {
    runMs: 14_000,
    rules: [{ type: "objectInZone", object: "cube", zone: "box" }],
    serial: ["gripped", "placed"],
  },
  "robot-chess": {
    runMs: 14_000,
    rules: [
      { type: "objectInZone", object: "e2", zone: "e4" },
      // The other pieces stay where they were.
      { type: "objectInZone", object: "c2", zone: "c2-square" },
    ],
    serial: ["e2-e4"],
  },
  "robot-scara": {
    runMs: 12_000,
    rules: [{ type: "objectInZone", object: "part", zone: "right" }],
    serial: ["moved"],
  },
  "robot-plotter": {
    runMs: 12_000,
    rules: [
      {
        type: "drawingMatches",
        tool: "pen",
        target: [mm(10, 10), mm(50, 10), mm(50, 50), mm(10, 50)],
        closed: true,
        tolerance: 0.0015,
        // The star is drawn too, so only coverage of the square is required here.
        minPrecision: 0.3,
      },
    ],
    serial: ["square done", "star done"],
  },
  "robot-cnc": {
    runMs: 25_000,
    rules: [
      {
        type: "drawingMatches",
        tool: "spindle",
        target: [cm(10, 10), cm(10, 40)],
        tolerance: 0.002,
        minPrecision: 0.2,
      },
      {
        type: "drawingMatches",
        tool: "spindle",
        target: [cm(25, 10), cm(45, 10), cm(45, 40), cm(25, 40)],
        closed: true,
        tolerance: 0.002,
        minPrecision: 0.6,
        // Cuts 1 mm deep, below the workpiece's top.
        maxHeight: CNC.top - 0.0005,
      },
    ],
    serial: ["G1 Y40 F600", "at X45.00 Y40.00", "done"],
  },
  "robot-printer": {
    runMs: 14_000,
    rules: [
      {
        type: "drawingMatches",
        tool: "hotend",
        target: [pm(40, 40), pm(60, 40), pm(60, 60), pm(40, 60)],
        closed: true,
        tolerance: 0.0015,
        // The fifth layer: 4 layers of 0.2 mm above the first.
        minHeight: PRINTER.plate + 0.0009,
        maxHeight: PRINTER.plate + 0.0011,
      },
    ],
    serial: ["layer 5", "done"],
  },
  "robot-delta": {
    runMs: 5000,
    rules: [
      { type: "maxTilt", maxDeg: 1 },
      // The laser under the effector dots the 30 mm circle on the floor (DELTA_CIRCLE).
      {
        type: "drawingMatches",
        tool: "pointer",
        target: DELTA_CIRCLE,
        closed: true,
        tolerance: 0.004,
        minPrecision: 0.8,
      },
    ],
    serial: ["circle done"],
  },
  "robot-conveyor": {
    runMs: 6000,
    rules: [
      { type: "objectInZone", object: "red1", zone: "bin" },
      { type: "objectInZone", object: "blue1", zone: "end", atEnd: false },
    ],
    serial: ["red", "blue"],
  },
  "robot-turret": {
    runMs: 5000,
    rules: [
      { type: "objectInZone", object: "launcher:ball1", zone: "target" },
      { type: "objectInZone", object: "launcher:ball3", zone: "target" },
    ],
    serial: ["fired 3"],
  },
};

describe.skipIf(!URL_)("arm and machine starter projects", { timeout: 300_000 }, () => {
  beforeAll(() => prepareWorld());

  it("every starter has an expectation", () => {
    expect(MACHINE_EXAMPLES.map((e) => e.id).sort()).toEqual(Object.keys(MACHINE_EXPECT).sort());
  });

  for (const e of MACHINE_EXAMPLES)
    it(`${e.id} does what its page says`, async () => {
      const x = MACHINE_EXPECT[e.id]!;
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
