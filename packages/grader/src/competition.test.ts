/**
 * Competition rules (T15.25): pushOut, stayInZone and lapTime pass a reference run and fail a
 * wrong one, and timed rules report their value in ms for the leaderboard.
 */
import { sumoRobot, twoWheelCar } from "@iotsprout/robot";
import { sumoRing, type InputEvent, type WorldSpecInput } from "@iotsprout/world";
import { describe, expect, it } from "vitest";
import { checkWorld } from "./world";

const sumo = (duty: number): InputEvent[] => [
  { step: 0, id: "l298n1:A", value: duty },
  { step: 0, id: "l298n1:B", value: duty },
];
const car = (duty: number): InputEvent[] => [
  { step: 0, id: "left", value: duty },
  { step: 0, id: "right", value: duty },
];

async function one(
  robot: unknown,
  world: WorldSpecInput,
  rule: unknown,
  ms: number,
  inputs: InputEvent[],
) {
  return (await checkWorld({ robot, world, rules: [rule], ms, inputs })).results[0]!;
}

describe("competition rules", { timeout: 60_000 }, () => {
  it("pushOut: driving into a passive opponent pushes it out; standing still does not", async () => {
    const rule = { type: "pushOut", object: "opponent", zone: "ring", maxMs: 3000 };
    const push = await one(sumoRobot(), sumoRing("passive"), rule, 3000, sumo(1));
    expect(push.passed, push.reason).toBe(true);
    expect(push.value).toBeGreaterThan(500);
    expect(push.value).toBeLessThan(3000);
    const idle = await one(sumoRobot(), sumoRing("passive"), rule, 3000, sumo(0));
    expect(idle.passed).toBe(false);
    expect(idle.reason).toContain("stayed inside");
  });

  it("pushOut: the hunter pushing an idle robot out counts as a loss, not a win", async () => {
    const r = await one(
      sumoRobot(),
      sumoRing(),
      { type: "pushOut", object: "opponent", zone: "ring" },
      8000,
      sumo(0),
    );
    expect(r.passed).toBe(false);
    expect(r.reason).toContain('left "ring" itself');
  });

  it("stayInZone: a robot that waits stays in; one driving straight leaves", async () => {
    const rule = { type: "stayInZone", zone: "ring" };
    expect((await one(sumoRobot(), sumoRing("passive"), rule, 2000, sumo(0))).passed).toBe(true);
    const out = await one(sumoRobot(), sumoRing("passive"), rule, 4000, sumo(-1));
    expect(out.passed).toBe(false);
    expect(out.reason).toContain('left "ring"');
  });

  it("lapTime: times from the start gate to the finish, through the gates in order", async () => {
    const world: WorldSpecInput = {
      version: 1,
      floor: { kind: "flat", size: [6, 6] },
      spawn: { position: [0, 0], heading: 0 },
      gates: [
        { id: "start", center: [0.3, 0], width: 0.4 },
        { id: "mid", center: [0.8, 0], width: 0.4 },
      ],
      goals: [{ id: "end", center: [1.3, 0], radius: 0.1 }],
    };
    const rule = { type: "lapTime", start: "start", gates: ["mid"], finish: "end" };
    const r = await one(twoWheelCar(), world, rule, 4000, car(1));
    expect(r.passed, r.reason).toBe(true);
    // About 0.9 m (0.3 to 1.2, the zone's near edge) at roughly 0.45 m/s.
    expect(r.value).toBeGreaterThan(1200);
    expect(r.value).toBeLessThan(3000);
    // Faster is a lower time: a slower duty takes longer.
    const slow = await one(twoWheelCar(), world, rule, 8000, car(0.5));
    expect(slow.value!).toBeGreaterThan(r.value!);
    const capped = await one(twoWheelCar(), world, { ...rule, maxMs: 500 }, 4000, car(1));
    expect(capped.passed).toBe(false);
    expect(capped.reason).toContain("longer than");
    const never = await one(twoWheelCar(), world, rule, 4000, car(0));
    expect(never.reason).toContain('never crossed the start "start"');
    const noGate = await one(twoWheelCar(), world, { ...rule, gates: ["nope"] }, 100, car(0));
    expect(noGate.reason).toContain('no gate or zone "nope"');
  });

  it("lapTime: maxOffLine refuses a lap that leaves the line", async () => {
    const world = (lineZ: number): WorldSpecInput => ({
      version: 1,
      floor: {
        kind: "flat",
        size: [6, 6],
        lines: [
          {
            points: [
              [-1, lineZ],
              [2, lineZ],
            ],
          },
        ],
      },
      spawn: { position: [0, 0], heading: 0 },
      gates: [{ id: "start", center: [0.3, 0], width: 0.4 }],
      goals: [{ id: "end", center: [1.3, 0], radius: 0.1 }],
    });
    const rule = { type: "lapTime", start: "start", finish: "end", maxOffLine: 0.1 };
    const on = await one(twoWheelCar(), world(0), rule, 4000, car(1));
    expect(on.passed, on.reason).toBe(true);
    const off = await one(twoWheelCar(), world(0.3), rule, 4000, car(1));
    expect(off.passed).toBe(false);
    expect(off.reason).toContain("left the line");
  });

  it("lapTime: a gate skipped means no finish", async () => {
    const world: WorldSpecInput = {
      version: 1,
      floor: { kind: "flat", size: [6, 6] },
      spawn: { position: [0, 0], heading: 0 },
      gates: [{ id: "side", center: [0.5, 1], width: 0.3 }],
      goals: [{ id: "end", center: [1.0, 0], radius: 0.1 }],
    };
    const r = await one(
      twoWheelCar(),
      world,
      { type: "lapTime", gates: ["side"], finish: "end" },
      4000,
      car(1),
    );
    expect(r.passed).toBe(false);
    expect(r.reason).toContain('gate "side"');
  });
});
