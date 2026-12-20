/**
 * The competition pieces of T15.25 in Rapier: the mini sumo robot, the built-in opponent's
 * wheel model and AI, and the competition sandboxes.
 */
import { robotMass, sumoRobot } from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import {
  EDGE_MARGIN,
  OPPONENT_NO_LOAD_SPEED,
  OPPONENT_STALL_FORCE,
  frictionCircle,
  hunterDuties,
  wheelForce,
} from "./forces/opponent";
import { initPhysics } from "./rapier";
import { SUMO_RING_RADIUS, lineRace, sumoRing } from "./sandboxes";
import { attitude } from "./telemetry";
import { World } from "./world";
import { worldSpec } from "./worldSpec";

beforeAll(() => initPhysics());

const out = (x: number, z: number) => Math.hypot(x, z) > SUMO_RING_RADIUS;

/** Runs the sumo ring with both robot motors at `duty`; positions every second. */
function bout(ai: "hunter" | "passive", duty: number, ms: number) {
  const w = new World(sumoRobot(), sumoRing(ai));
  w.setInput("l298n1:A", duty);
  w.setInput("l298n1:B", duty);
  const robot: [number, number][] = [];
  const opp: [number, number][] = [];
  for (let t = 0; t < ms; t += 100) {
    w.run(100);
    const r = w.chassis.translation();
    const o = w.bodies.get("opponent")!.translation();
    robot.push([r.x, r.z]);
    opp.push([o.x, o.z]);
  }
  const result = {
    robot,
    opp,
    hash: w.trajectoryHash,
    pitch: attitude(w.chassis.rotation()).pitch,
  };
  w.free();
  return result;
}

describe("opponent wheel model", () => {
  it("F = F_stall·(duty − v/v₀): stall force at rest, none at the no-load speed, braking at 0", () => {
    expect(wheelForce(1, 0)).toBeCloseTo(OPPONENT_STALL_FORCE, 9);
    expect(wheelForce(1, OPPONENT_NO_LOAD_SPEED)).toBeCloseTo(0, 9);
    expect(wheelForce(0.5, OPPONENT_NO_LOAD_SPEED / 2)).toBeCloseTo(0, 9);
    expect(wheelForce(0, 0.4)).toBeCloseTo(
      (-OPPONENT_STALL_FORCE * 0.4) / OPPONENT_NO_LOAD_SPEED,
      9,
    );
    // Duty is clamped to ±1, as a motor driver's PWM is.
    expect(wheelForce(3, 0)).toBeCloseTo(OPPONENT_STALL_FORCE, 9);
  });

  it("the N20 numbers: 0.6 kgf·cm at 6 V on a 21.5 mm wheel, run at 7.4 V", () => {
    const torque = 0.6 * 0.0980665 * (7.4 / 6);
    expect(torque / 0.0215).toBeCloseTo(OPPONENT_STALL_FORCE, 1);
    expect(((300 * 2 * Math.PI) / 60) * (7.4 / 6) * 0.0215).toBeCloseTo(OPPONENT_NO_LOAD_SPEED, 2);
  });

  it("caps forward and sideways force together to the friction circle μN", () => {
    expect(frictionCircle(1, 1, 5)).toEqual([1, 1]);
    const [f, s] = frictionCircle(3, 4, 2.5);
    expect(Math.hypot(f, s)).toBeCloseTo(2.5, 9);
    expect(f / s).toBeCloseTo(3 / 4, 9);
    expect(frictionCircle(3, 4, 0)).toEqual([0, 0]);
  });

  it("the hunter drives straight at a target ahead and nearly on the spot for one behind", () => {
    const [l, r] = hunterDuties({ x: 0, z: 0, heading: 0 }, { x: 1, z: 0 }, 0.6);
    expect(l).toBeCloseTo(0.6, 9);
    expect(r).toBeCloseTo(0.6, 9);
    // Heading 0 faces +x; −z is to the left, so a target at −z needs a left turn.
    const [l2, r2] = hunterDuties({ x: 0, z: 0, heading: 0 }, { x: 0, z: -1 }, 0.6);
    expect(r2).toBeGreaterThan(l2);
    const [l3, r3] = hunterDuties({ x: 0, z: 0, heading: 0 }, { x: -1, z: 0.01 }, 0.6);
    expect(Math.abs(r3 - l3)).toBeGreaterThan(Math.abs(r3 + l3) * 5);
  });
});

describe("sumo ring", { timeout: 60_000 }, () => {
  it("the sumo robot is inside the mini sumo limits and sits level with its scoop off the floor", () => {
    const m = robotMass(sumoRobot());
    expect(m.mass).toBeLessThanOrEqual(0.5);
    const w = new World(sumoRobot(), sumoRing("passive"));
    w.run(1000);
    const t = w.chassis.translation();
    expect(Math.abs(attitude(w.chassis.rotation()).pitch)).toBeLessThan(1);
    expect(Math.hypot(t.x + 0.2, t.z)).toBeLessThan(0.005);
    w.free();
  });

  it("the hunter waits 3 s, then pushes a robot whose motors are off out of the ring and goes back", () => {
    const b = bout("hunter", 0, 8000);
    expect(b.robot[25]![0]).toBeCloseTo(-0.2, 2);
    const outAt = b.robot.findIndex(([x, z]) => out(x, z));
    expect(outAt).toBeGreaterThan(30);
    expect(outAt).toBeLessThan(60);
    // Back near the middle, inside the ring.
    const [ox, oz] = b.opp.at(-1)!;
    expect(Math.hypot(ox, oz)).toBeLessThan(SUMO_RING_RADIUS - EDGE_MARGIN);
  });

  it("a passive opponent stays put until the robot drives into it and pushes it out", () => {
    const still = bout("passive", 0, 3000);
    expect(still.opp.at(-1)![0]).toBeCloseTo(0.2, 3);
    const pushed = bout("passive", 1, 3000);
    expect(pushed.opp.some(([x, z]) => out(x, z))).toBe(true);
  });

  it("the bout repeats exactly", () => {
    expect(bout("hunter", 0.5, 5000).hash).toBe(bout("hunter", 0.5, 5000).hash);
  });

  it("the ring's white border is a floor line the edge sensor can see", () => {
    const s = worldSpec.parse(sumoRing());
    expect(s.floor.color).toBe("#111111");
    expect(s.floor.lines[0]!.color).toBe("#ffffff");
    expect(s.goals[0]!.radius).toBe(SUMO_RING_RADIUS);
  });
});

describe("line race", () => {
  it("starts behind the start gate, with the finish just behind the robot", () => {
    const s = worldSpec.parse(lineRace());
    const gate = s.gates.find((g) => g.id === "start")!;
    expect(s.spawn.position[0]).toBeLessThan(gate.center[0]);
    const finish = s.goals.find((g) => g.id === "finish")!;
    expect(Math.abs(finish.center[0] - s.spawn.position[0])).toBeGreaterThan(finish.radius!);
  });
});
