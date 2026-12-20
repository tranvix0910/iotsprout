/**
 * The advanced starter projects (T15.27–T15.29) run end to end in the grader: the sketch is
 * compiled, one Uno per robot runs it in lockstep with the shared physics world, and the
 * robots do their job. Needs COMPILER_URL (docs/SETUP.md); skipped without it.
 */
import { Checkpoints, type Project } from "@iotsprout/circuit";
import { grade, type GradeOptions } from "@iotsprout/grader";
import { prepareWorld, worldSandbox } from "@iotsprout/grader/world";
import { beforeAll, describe, expect, it } from "vitest";
import {
  cloneSketch,
  intersectionSketch,
  laneSketch,
  lidarSketch,
  platoonSketch,
} from "./advancedSketches";
import { laneLoopCentre } from "@iotsprout/world/spec";
import {
  ADVANCED_EXAMPLES,
  intersectionProject,
  laneProject,
  lidarProject,
  platoonProject,
} from "./advancedSamples";
import { autopilot, recorder, train, type Model, type Sample } from "./cloning";

let cloned: Model | undefined;
import { SWARM_OFFSETS, swarmProject } from "./droneSamples";

const URL_ = process.env.COMPILER_URL;

async function compile(code: string, board = "arduino:avr:uno"): Promise<string> {
  const res = await fetch(new URL("/compile", URL_), {
    method: "POST",
    headers: { "content-type": "application/json", connection: "close" },
    body: JSON.stringify({ code, board }),
  });
  const body = (await res.json()) as { ok: boolean; hex: string; log: string };
  expect(body.ok, body.log).toBe(true);
  return body.hex;
}

const fqbn = (p: Project) => (p.board === "arduino-mega" ? "arduino:avr:mega" : "arduino:avr:uno");
const run = async (
  project: Project,
  rules: unknown[],
  runMs: number,
  network?: GradeOptions["network"],
) =>
  grade(project, await compile(project.code, fqbn(project)), Checkpoints.parse({ runMs, rules }), {
    sandbox: worldSandbox,
    network,
  });

const PLATOON_RULES = [
  { type: "platoon", min: 0.15, max: 0.45, minShare: 0.9, minDistance: 2, fromMs: 1500 },
  { type: "robotsApart", min: 0.19 },
];

describe.skipIf(!URL_)("advanced starter projects", () => {
  beforeAll(() => prepareWorld());

  it("every starter is registered", () => {
    expect(ADVANCED_EXAMPLES.map((e) => e.id)).toEqual([
      "robot-lidar-map",
      "robot-lane-camera",
      "robot-platoon",
      "robot-crossroads",
      "drone-swarm",
      "robot-behaviour-cloning",
    ]);
  });

  it("A13: three cars platoon 15–45 cm apart behind the leader and never touch", async () => {
    const r = await run(platoonProject(), PLATOON_RULES, 11000);
    console.log(r.results.map((x) => x.reason));
    expect(r.passed, JSON.stringify(r.results.map((x) => x.reason))).toBe(true);
  }, 300_000);

  it("A13: without the feedforward and with a weak gain the followers fall behind", async () => {
    const r = await run(
      platoonProject(platoonSketch({ feedforward: false, kp: 1 })),
      PLATOON_RULES,
      11000,
    );
    expect(r.passed).toBe(false);
    expect(r.results[0]!.reason).toMatch(/behind the robot ahead/);
  }, 300_000);

  const SWARM_RULES = [
    {
      type: "formation",
      offsets: SWARM_OFFSETS.slice(1),
      tolerance: 0.6,
      altitude: 1,
      minShare: 0.8,
      fromMs: 9000,
    },
    { type: "robotsApart", min: 0.8 },
  ];

  it("D13: three drones fly a triangle behind drone 0 and keep apart", async () => {
    const r = await run(swarmProject(), SWARM_RULES, 20000);
    console.log(r.results.map((x) => x.reason));
    expect(r.passed, JSON.stringify(r.results.map((x) => x.reason))).toBe(true);
  }, 600_000);

  it("D13: followers that chase only the leader's position lag out of the formation", async () => {
    const r = await run(swarmProject({ feedforward: false }), SWARM_RULES, 20000);
    expect(r.passed).toBe(false);
    expect(r.results[0]!.reason).toMatch(/from its place/);
  }, 600_000);

  const LIDAR_RULES = [
    { type: "reachZone", zone: "goal", stay: true },
    { type: "noCollision" },
    { type: "serialContains", text: "goal" },
  ];

  it("A8: the lidar car maps the room, plans round the half wall with A* and reaches the goal", async () => {
    const r = await run(lidarProject(), LIDAR_RULES, 40000);
    console.log(r.results.map((x) => x.reason));
    expect(r.passed, JSON.stringify(r.results.map((x) => x.reason))).toBe(true);
  }, 900_000);

  it("A8: driving straight at the goal without a plan runs into the half wall", async () => {
    const r = await run(lidarProject(lidarSketch({ plan: false })), LIDAR_RULES, 40000);
    expect(r.passed).toBe(false);
  }, 900_000);

  const LANE_RULES = [
    {
      type: "pathError",
      path: [...laneLoopCentre(), laneLoopCentre()[0]!],
      maxMean: 0.05,
      maxError: 0.12,
      minDistance: 6,
    },
    { type: "noCollision" },
  ];

  it("A9: the camera car keeps to the middle of the lane for more than a lap", async () => {
    const r = await run(laneProject(), LANE_RULES, 30000);
    expect(r.passed, JSON.stringify(r.results.map((x) => x.reason))).toBe(true);
  }, 900_000);

  it("A9: steering away from the lane centre (the sign flipped) leaves the lane", async () => {
    const r = await run(laneProject(laneSketch({ sign: -1 })), LANE_RULES, 30000);
    expect(r.passed).toBe(false);
  }, 900_000);

  it("A9: without the remembered lane width the car loses the lane in the first curve", async () => {
    const r = await run(laneProject(laneSketch({ memory: false })), LANE_RULES, 30000);
    expect(r.passed).toBe(false);
  }, 900_000);

  const CROSS_RULES = [
    { type: "reachZone", zone: "east", stay: true, robot: 0 },
    { type: "reachZone", zone: "north", stay: true, robot: 1 },
    { type: "robotsApart", min: 0.25 },
    { type: "noCollision" },
  ];

  it("A13: at the crossroads car 1 waits for car 0's clear message and both reach their goals", async () => {
    const r = await run(intersectionProject(), CROSS_RULES, 14000);
    expect(r.passed, JSON.stringify(r.results.map((x) => x.reason))).toBe(true);
  }, 300_000);

  it("A13: a car that does not give way meets the other in the box", async () => {
    const r = await run(
      intersectionProject(intersectionSketch({ giveWay: false })),
      CROSS_RULES,
      14000,
    );
    expect(r.passed).toBe(false);
    expect(r.results[2]!.reason).toMatch(/came within/);
  }, 300_000);

  it("A12: a model trained on the lane keeper's pictures and steering drives the lap itself", async () => {
    const samples: Sample[] = [];
    // Record: the car's own lane keeper drives and shares its steering; the page pairs it with
    // the frames.
    await run(laneProject(cloneSketch()), [{ type: "noCollision" }], 30000, (b) => {
      recorder(b, samples);
    });
    expect(samples.length).toBeGreaterThan(200);
    const model = train(samples);
    // Drive: the model publishes "drive/cmd" for every frame and the car obeys it.
    const r = await run(laneProject(cloneSketch()), LANE_RULES, 30000, (b) => {
      autopilot(b, model);
    });
    expect(r.passed, JSON.stringify(r.results.map((x) => x.reason))).toBe(true);
    cloned = model;
  }, 900_000);

  it("A12: a model trained on steering of the wrong sign drives off the lane", async () => {
    const wrong = { weights: cloned!.weights.map((w) => -w), bias: -cloned!.bias };
    const r = await run(laneProject(cloneSketch()), LANE_RULES, 30000, (b) => {
      autopilot(b, wrong);
    });
    expect(r.passed).toBe(false);
  }, 900_000);
});
