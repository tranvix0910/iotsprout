import { twoWheelCar } from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import { initPhysics } from "./rapier";
import { createSession, fleetHash, fleetSize, replayFleet } from "./session";
import { World } from "./world";

beforeAll(() => initPhysics());

const room = (fleet: [number, number][]) => ({
  version: 1 as const,
  floor: { kind: "flat" as const, size: [6, 6] as [number, number] },
  spawn: { position: [0, 0] as [number, number], heading: 0 },
  fleet: fleet.map((position) => ({ position, heading: 0 })),
});

describe("several robots in one world (T15.27)", () => {
  it("guests start at their fleet places and drive on their own inputs", () => {
    const w = new World(
      twoWheelCar(),
      room([
        [0, 1],
        [-1, 0],
      ]),
    );
    const a = w.addGuest(),
      b = w.addGuest();
    expect(() => w.addGuest()).toThrow(/places for 3/);
    expect(a.chassis.translation().z).toBeCloseTo(1, 3);
    expect(b.chassis.translation().x).toBeCloseTo(-1, 3);
    // Robot 0 drives, robot 1 drives backward, robot 2 brakes.
    w.setInput("left", 0.6);
    w.setInput("right", 0.6);
    a.setInput("left", -0.6);
    a.setInput("right", -0.6);
    w.run(1500);
    expect(a.steps).toBe(1500);
    expect(w.chassis.translation().x).toBeGreaterThan(0.2);
    expect(a.chassis.translation().x).toBeLessThan(-0.2);
    expect(Math.abs(b.chassis.translation().x + 1)).toBeLessThan(0.01);
    w.free();
  });

  it("robots collide with each other", () => {
    const w = new World(twoWheelCar(), room([[0.5, 0]]));
    const parked = w.addGuest();
    w.setInput("left", 0.8);
    w.setInput("right", 0.8);
    w.run(2500);
    // The first robot drove into the parked one and pushed it forward.
    expect(parked.chassis.translation().x).toBeGreaterThan(0.55);
    expect(w.chassis.translation().x).toBeLessThan(parked.chassis.translation().x);
    w.free();
  });

  it("a robot never collides with itself, so a guest's own bodies stay together", () => {
    const w = new World(twoWheelCar(), room([[0, 1]]));
    const g = w.addGuest();
    w.run(500);
    // Resting on its wheels at the same height as the host.
    expect(g.chassis.translation().y).toBeCloseTo(w.chassis.translation().y, 3);
    w.free();
  });

  it("a session streams every robot and replays all of them exactly", async () => {
    const load = { robot: twoWheelCar(), world: room([[-0.6, 0]]) };
    expect(fleetSize(load)).toBe(1);
    const s = createSession(load, [], [[]]);
    expect(s.bodies.map((b) => b.id)).toEqual([
      "chassis",
      "left",
      "right",
      "r1:chassis",
      "r1:left",
      "r1:right",
    ]);
    s.setInput("left", 0.5);
    s.world.guests[0]!.setInput("right", 0.5);
    for (let i = 0; i < 800; i++) s.step();
    expect(s.poses().length).toBe(6 * 7);
    expect(s.telemetry().fleet).toHaveLength(1);
    const r = await s.replay();
    expect(r.inputs).toBe(2);
    expect(r.replayHash).toBe(r.liveHash);
    // The guest's own recording drives the guest in the replay.
    const again = await replayFleet(load, [s.world.recording, s.world.guests[0]!.recording], 800);
    expect(fleetHash(again)).toBe(fleetHash(s.world));
    again.free();
    s.free();
  });

  it("guests draw their own noise: adding a robot does not change the first robot's run", () => {
    const one = new World(twoWheelCar(), room([[0, 1]]), { seed: 3 });
    one.setInput("left", 0.4);
    one.run(300);
    const two = new World(twoWheelCar(), room([[0, 1]]), { seed: 3 });
    two.addGuest();
    two.setInput("left", 0.4);
    two.run(300);
    expect(two.trajectoryHash).toBe(one.trajectoryHash);
    one.free();
    two.free();
  });
});
