import { beforeAll, describe, expect, it } from "vitest";
import { runHeadless, replay } from "./lockstep";
import { headingOf } from "./math";
import { initPhysics, RAPIER } from "./rapier";
import { TT_MOTOR, twoWheelCar } from "@iotsprout/robot";
import { lineTrack, maze, mazeOpenings, SANDBOXES } from "./sandboxes";
import { createSession } from "./session";
import { SG90 } from "./forces/servo";
import { NEMA17 } from "./forces/stepper";
import { servoPlugin, stepperPlugin } from "./forces/joints";
import { POSE_STRIDE, World, type InputEvent, type WorldPlugin } from "./world";
import { distanceToLine, floorColorAt, inGoal, worldSpec } from "./worldSpec";

beforeAll(() => initPhysics());

const flat = { version: 1 as const };
const both = (duty: number, step = 0): InputEvent[] => [
  { step, id: "left", value: duty },
  { step, id: "right", value: duty },
];

describe("World: 2WD car", () => {
  it("travels v·t within 2% at a fixed duty", async () => {
    // Free speed of a TT motor at half duty: ω = 0.5 × 20.944 rad/s; v = ω·r with r = 32.5 mm.
    const v = 0.5 * TT_MOTOR.noLoadSpeed * 0.0325;
    let x1 = 0;
    const w = await runHeadless({
      // A bench supply at the rated 6 V: the car's AA pack would give 6.2 V when full.
      robot: { ...twoWheelCar(), battery: undefined },
      world: flat,
      ms: 3000,
      inputs: both(0.5),
      // Measure after the 1 s spin-up, over 2 s of steady driving.
      onStep: (w) => void (w.steps === 1000 && (x1 = w.chassis.translation().x)),
    });
    const dist = w.chassis.translation().x - x1;
    expect(Math.abs(dist - v * 2) / (v * 2)).toBeLessThan(0.02);
    expect(Math.abs(w.chassis.translation().z)).toBeLessThan(0.01); // straight
    w.free();
  });

  it("turns on the spot with opposite duties", async () => {
    const w = await runHeadless({
      robot: twoWheelCar(),
      world: flat,
      ms: 500,
      inputs: [
        { step: 0, id: "left", value: -0.5 },
        { step: 0, id: "right", value: 0.5 },
      ],
    });
    // Left wheel backward, right forward: the robot turns left, counter-clockwise from above.
    expect(headingOf(w.chassis.rotation())).toBeGreaterThan(20);
    // It pivots about the axle midpoint 4 cm ahead of the chassis centre, so the centre moves
    // on a 4 cm circle.
    expect(Math.hypot(w.chassis.translation().x, w.chassis.translation().z)).toBeLessThan(0.09);
    w.free();
  });

  it("gives the same trajectory hash for the same inputs and seed", async () => {
    const run = () =>
      runHeadless({
        robot: twoWheelCar(),
        world: maze({ cells: 4, seed: 3 }),
        ms: 1500,
        seed: 9,
        inputs: [...both(0.8), { step: 400, id: "left", value: -0.3 }],
      });
    const a = await run(),
      b = await run();
    expect(a.trajectoryHash).toBe(b.trajectoryHash);
    expect(a.poses()).toEqual(b.poses());
    const c = await runHeadless({
      robot: twoWheelCar(),
      world: maze({ cells: 4, seed: 3 }),
      ms: 1500,
      inputs: both(0.8),
    });
    expect(c.trajectoryHash).not.toBe(a.trajectoryHash);
    for (const w of [a, b, c]) w.free();
  });

  it("replays a recording to the same trajectory", async () => {
    const live = await runHeadless({
      robot: twoWheelCar(),
      world: flat,
      ms: 800,
      // A "controller" changing its mind as it goes, as firmware would.
      onStep: (w) => {
        w.setInput("left", w.steps < 300 ? 1 : 0.2);
        w.setInput("right", w.steps < 500 ? 0.6 : -0.4);
      },
    });
    const again = await replay({ robot: twoWheelCar(), world: flat, ms: 800 }, live.recording);
    expect(again.trajectoryHash).toBe(live.trajectoryHash);
    live.free();
    again.free();
  });

  it("simulates 1 s of a 2WD car in under 100 ms on Node", async () => {
    await runHeadless({ robot: twoWheelCar(), world: flat, ms: 200, inputs: both(1) }).then((w) =>
      w.free(),
    );
    const t0 = performance.now();
    const w = await runHeadless({
      robot: twoWheelCar(),
      world: lineTrack(),
      ms: 1000,
      inputs: both(1),
    });
    const elapsed = performance.now() - t0;
    w.free();
    // 100 ms is the budget on a developer machine; shared CI runners measured ~2x slower.
    expect(elapsed).toBeLessThan(process.env.CI ? 300 : 100);
  });

  it("slows down as the battery sags", async () => {
    const battery = { chemistry: "nimh" as const, cells: 4, capacity: 2000, internalResistance: 1 };
    const w = await runHeadless({
      robot: twoWheelCar(battery),
      world: flat,
      ms: 1500,
      inputs: both(1),
    });
    // 4 × 1.4 V = 5.6 V open circuit, less 1 Ω × the motors' current: below the 6 V rated speed.
    const speed = w.wheelSpeed(w.wheels[0]!);
    expect(speed).toBeLessThan(TT_MOTOR.noLoadSpeed * (5.6 / 6));
    expect(speed).toBeGreaterThan(TT_MOTOR.noLoadSpeed * 0.7);
    expect(w.battery!.soc).toBeLessThan(1);
    expect(w.battery!.current).toBeGreaterThan(0);
    w.free();
  });

  it("drains duty × winding current from the battery, and nothing while braking", async () => {
    const w = await runHeadless({ robot: twoWheelCar(), world: flat, ms: 100, inputs: both(0.3) });
    const winding = w.wheels.reduce((a, x) => a + x.current, 0);
    expect(winding).toBeGreaterThan(0.1); // still accelerating at 100 ms
    expect(w.battery!.current).toBeCloseTo(0.3 * winding, 6);
    // Brake: the wheels still turn, the winding current flows, the pack supplies none of it.
    w.setInput("left", 0);
    w.setInput("right", 0);
    w.step();
    expect(Math.abs(w.wheels[0]!.current)).toBeGreaterThan(0.1);
    expect(w.battery!.current).toBe(0);
    w.free();
  });

  it("stops at a wall", async () => {
    const w = await runHeadless({
      robot: twoWheelCar(),
      world: { version: 1, walls: [{ from: [0.5, -1], to: [0.5, 1], height: 0.1 }] },
      ms: 3000,
      inputs: both(1),
    });
    // Chassis front is 0.1 m ahead of its centre; the wall face is at 0.494.
    expect(w.chassis.translation().x).toBeLessThan(0.4);
    expect(w.chassis.translation().x).toBeGreaterThan(0.3);
    w.free();
  });
});

describe("World: plugins and streaming", () => {
  it("runs plugin hooks around each step in order", async () => {
    const calls: string[] = [];
    const p = (name: string): WorldPlugin => ({
      name,
      setup: () => calls.push(`${name}.setup`),
      beforeStep: (w) => calls.push(`${name}.before@${w.steps}`),
      afterStep: (w) => calls.push(`${name}.after@${w.steps}`),
    });
    const w = new World(twoWheelCar(), flat, { plugins: [p("a"), p("b")] });
    w.step();
    expect(calls).toEqual([
      "a.setup",
      "b.setup",
      "a.before@0",
      "b.before@0",
      "a.after@1",
      "b.after@1",
    ]);
    w.free();
  });

  it("streams poses of the chassis, wheels and objects as a Float32Array", () => {
    const s = createSession({
      robot: twoWheelCar(),
      world: {
        version: 1,
        movables: [
          {
            shape: "box",
            size: [0.05, 0.05, 0.05],
            position: [1, 0.025, 0],
            mass: 0.1,
            id: "cube",
          },
        ],
        scripted: [
          {
            shape: "sphere",
            radius: 0.05,
            id: "ball",
            path: [
              [0, 1],
              [1, 1],
            ],
            speed: 0.5,
          },
        ],
      },
    });
    expect(s.bodies.map((b) => b.id)).toEqual(["cube", "ball", "chassis", "left", "right"]);
    for (let i = 0; i < 1000; i++) s.step();
    const poses = s.poses();
    expect(poses).toBeInstanceOf(Float32Array);
    expect(poses.length).toBe(5 * POSE_STRIDE);
    // The scripted ball moved 0.5 m along its path in 1 s.
    expect(poses[1 * POSE_STRIDE]).toBeCloseTo(0.5, 2);
    // The cube rests on the floor.
    expect(poses[1]).toBeCloseTo(0.025, 2);
    s.free();
  });

  it("drives a joint like an SG90 servo, at the datasheet speed", () => {
    const w = new World({ version: 1, chassis: { size: [0.1, 0.1, 0.1], mass: 1 } }, flat);
    const arm = w.physics.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.2, 0));
    w.physics.createCollider(RAPIER.ColliderDesc.cuboid(0.03, 0.005, 0.005).setMass(0.01), arm);
    const servo = servoPlugin(
      "s1",
      SG90,
      {
        parent: w.chassis,
        child: arm,
        anchorParent: { x: 0, y: 0.15, z: 0 },
        anchorChild: { x: 0, y: -0.05, z: 0 },
        axis: { x: 0, y: 1, z: 0 },
      },
      0,
    );
    w.addPlugin(servo.plugin);
    w.run(50);
    w.setInput("s1", 1472); // 90°
    w.run(100);
    // 600°/s for 0.1 s: 60° of the 90°.
    expect(servo.state.setPoint).toBeCloseTo(60, 0);
    expect(servo.state.angle).toBeCloseTo(60, -1);
    w.run(200);
    expect(servo.state.angle).toBeGreaterThan(88);
    expect(servo.state.angle).toBeLessThan(92);
    w.free();
  });

  it("drives a joint like a stepper and loses steps when overloaded", () => {
    const build = (blocked: boolean) => {
      const w = new World({ version: 1, chassis: { size: [0.1, 0.1, 0.1], mass: 10 } }, flat);
      const disc = w.physics.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.2, 0),
      );
      w.physics.createCollider(RAPIER.ColliderDesc.cylinder(0.005, 0.02).setMass(0.02), disc);
      const st = stepperPlugin("x", NEMA17, {
        parent: w.chassis,
        child: disc,
        anchorParent: { x: 0, y: 0.15, z: 0 },
        anchorChild: { x: 0, y: -0.05, z: 0 },
        axis: { x: 0, y: 1, z: 0 },
      });
      w.addPlugin(st.plugin);
      if (blocked) {
        // An arm on the disc hits a fixed block at about 40°, short of the 90° asked for.
        w.physics.createCollider(
          RAPIER.ColliderDesc.cuboid(0.025, 0.003, 0.003)
            .setTranslation(0.025, 0, 0)
            .setMass(0.001),
          disc,
        );
        w.physics.createCollider(
          RAPIER.ColliderDesc.cuboid(0.005, 0.005, 0.005).setTranslation(0.035, 0.25, -0.03),
        );
      }
      return { w, st };
    };
    const free = build(false);
    for (let s = 1; s <= 50; s++) {
      free.w.setInput("x", s);
      free.w.run(5);
    }
    free.w.run(50);
    expect((free.st.state.angle * 180) / Math.PI).toBeCloseTo(90, 0); // 50 × 1.8°
    expect(free.st.state.slip).toBe(0);
    free.w.free();

    const held = build(true);
    for (let s = 1; s <= 50; s++) {
      held.w.setInput("x", s);
      held.w.run(5);
    }
    held.w.run(50);
    // The brake holds the rotor back: it slips whole electrical cycles (4 steps each).
    expect(held.st.state.slip).toBeLessThan(0);
    expect(Math.abs(held.st.state.slip % 4)).toBe(0);
    expect((held.st.state.angle * 180) / Math.PI).toBeLessThan(80);
    held.w.free();
  });
});

describe("WorldSpec", () => {
  it("validates and fills defaults", () => {
    const s = worldSpec.parse({ version: 1 });
    expect(s.floor.kind).toBe("flat");
    expect(s.gravity).toBe(9.81);
    expect(() =>
      worldSpec.parse({ version: 1, walls: [{ from: [0, 0], to: [1e6, 0] }] }),
    ).toThrow();
    expect(() => worldSpec.parse({ version: 2 })).toThrow();
    expect(() => worldSpec.parse({ version: 1, goals: [{ id: "g", center: [0, NaN] }] })).toThrow();
    const hf = { kind: "heightfield", size: [4, 4], rows: 3, cols: 3 } as const;
    expect(() => worldSpec.parse({ version: 1, floor: { ...hf, heights: [0, 0] } })).toThrow();
    expect(
      worldSpec.parse({ version: 1, floor: { ...hf, heights: Array(9).fill(0) } }),
    ).toBeTruthy();
  });

  it("builds a heightfield floor the car rests on", async () => {
    const rows = 5,
      cols = 5;
    const w = await runHeadless({
      robot: twoWheelCar(),
      world: {
        version: 1,
        floor: {
          kind: "heightfield",
          size: [4, 4],
          rows,
          cols,
          heights: Array(rows * cols).fill(0.2),
        },
      },
      ms: 500,
    });
    expect(w.chassis.translation().y).toBeGreaterThan(0.2);
    expect(w.chassis.translation().y).toBeLessThan(0.3);
    w.free();
  });

  it("reads floor lines and goal zones", () => {
    const s = worldSpec.parse(lineTrack());
    // Start point sits on the bottom straight at z = 0.5.
    expect(floorColorAt(s, 0, 0.5)).toBe("#111111");
    expect(floorColorAt(s, 0, 0.53)).toBe("#f2f2f2");
    expect(distanceToLine(s, 0, 0.6)).toBeCloseTo(0.1 - 0.0095, 6);
    expect(inGoal(s.goals[0]!, 0.05, 0.5)).toBe(true);
    expect(inGoal({ id: "c", center: [0, 0], radius: 1, color: "#000000" }, 0.8, 0.8)).toBe(false);
  });
});

describe("Sample sandboxes", () => {
  it("all build in Rapier", () => {
    for (const [id, make] of Object.entries(SANDBOXES)) {
      const w = new World(twoWheelCar(), make());
      w.run(10);
      expect(w.chassis.translation().y, id).toBeGreaterThan(0);
      w.free();
    }
  });

  it("the maze is seeded, perfect and enclosed", () => {
    const n = 8,
      cell = 0.18;
    const a = maze({ cells: n, seed: 5 });
    expect(maze({ cells: n, seed: 5 })).toEqual(a);
    expect(maze({ cells: n, seed: 6 }).walls).not.toEqual(a.walls);
    // A perfect maze on n² cells is a spanning tree: n² − 1 openings, every cell reachable.
    const open = mazeOpenings(a, n, cell);
    let openings = 0;
    const seen = new Set(["0,0"]);
    const todo: [number, number][] = [[0, 0]];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        openings += (open.east(i, j) ? 1 : 0) + (open.south(i, j) ? 1 : 0);
    while (todo.length) {
      const [i, j] = todo.pop()!;
      const next: [number, number, boolean][] = [
        [i + 1, j, open.east(i, j)],
        [i - 1, j, i > 0 && open.east(i - 1, j)],
        [i, j + 1, open.south(i, j)],
        [i, j - 1, j > 0 && open.south(i, j - 1)],
      ];
      for (const [x, y, ok] of next)
        if (ok && !seen.has(`${x},${y}`)) {
          seen.add(`${x},${y}`);
          todo.push([x, y]);
        }
    }
    expect(openings).toBe(n * n - 1);
    expect(seen.size).toBe(n * n);
  });

  it("the car cannot leave the start cell of a closed maze corner by driving straight back", async () => {
    // Facing -x from the start cell, the outer wall at x = 0 stops it.
    const spec = maze({ cells: 4, seed: 2 });
    spec.spawn = { position: [0.09, 0.09], heading: 180 };
    const w = await runHeadless({ robot: twoWheelCar(), world: spec, ms: 2000, inputs: both(1) });
    expect(w.chassis.translation().x).toBeGreaterThan(0);
    w.free();
  });
});
