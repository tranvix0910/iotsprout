/**
 * Navigation tracks (A4–A7, W8): the rocker-bogie differential, the Micromouse maze with its
 * middle goal, and the odometry, follow, GPS park and Mars terrain sandboxes.
 */
import { micromouse, rockerBogie } from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import {
  differentialTorque,
  DIFFERENTIAL_DAMPING,
  DIFFERENTIAL_STIFFNESS,
} from "./forces/differential";
import { runHeadless } from "./lockstep";
import { initPhysics } from "./rapier";
import { followTrack, gpsPark, marsTerrain, maze, mazeOpenings, PARK_WAYPOINTS } from "./sandboxes";
import { jointAngle, World } from "./world";
import { worldSpec } from "./worldSpec";

beforeAll(() => initPhysics());

describe("differential (rocker-bogie link)", () => {
  it("pushes the rockers toward equal and opposite angles", () => {
    expect(differentialTorque(0.1, -0.1, 0, 0)).toBeCloseTo(0, 12);
    // Both tipped up by 0.05 rad: e = 0.1, τ = −k·e on each.
    expect(differentialTorque(0.05, 0.05, 0, 0)).toBeCloseTo(-DIFFERENTIAL_STIFFNESS * 0.1, 9);
    expect(differentialTorque(0, 0, 1, 1)).toBeCloseTo(-DIFFERENTIAL_DAMPING * 2, 9);
    expect(differentialTorque(-0.05, -0.05, 0, 0)).toBeGreaterThan(0);
  });

  it("holds the rockers level on the flat and stays stable at the 1 ms step", () => {
    const w = new World(rockerBogie(), { version: 1, floor: { kind: "flat", size: [4, 4] } });
    w.run(1500);
    const spec = w.robotSpec;
    const angle = (id: string) => {
      const j = spec.joints.find((x) => x.id === id)!;
      return jointAngle(w.bodies.get(j.parent)!, w.bodies.get(j.child)!, {
        x: j.axis[0],
        y: j.axis[1],
        z: j.axis[2],
      });
    };
    const { left, right } = spec.differential!;
    // On the flat both rockers rest level, and the sum stays tiny.
    expect(Math.abs(angle(left) + angle(right))).toBeLessThan(0.01);
    expect(w.chassis.translation().y).toBeGreaterThan(0);
    w.free();
  });
});

describe("Micromouse maze", () => {
  it("opens the 2 × 2 goal in the middle and stays a connected maze", () => {
    const n = 16,
      cell = 0.18;
    const spec = maze({ cells: n, seed: 5, goal: "center" });
    expect(maze({ cells: n, seed: 5, goal: "center" })).toEqual(spec);
    const open = mazeOpenings(spec, n, cell);
    expect(open.east(7, 7) && open.east(7, 8) && open.south(7, 7) && open.south(8, 7)).toBe(true);
    const goal = spec.goals![0]!;
    expect(goal.center).toEqual([1.44, 1.44]);
    // Every cell reachable from the start.
    const seen = new Set(["0,0"]);
    const todo: [number, number][] = [[0, 0]];
    while (todo.length) {
      const [i, j] = todo.pop()!;
      for (const [x, y, ok] of [
        [i + 1, j, open.east(i, j)],
        [i - 1, j, i > 0 && open.east(i - 1, j)],
        [i, j + 1, open.south(i, j)],
        [i, j - 1, j > 0 && open.south(i, j - 1)],
      ] as [number, number, boolean][])
        if (ok && !seen.has(`${x},${y}`)) {
          seen.add(`${x},${y}`);
          todo.push([x, y]);
        }
    }
    expect(seen.size).toBe(n * n);
    expect(() => maze({ cells: 5, goal: "center" })).toThrow("even");
  });

  it("the micromouse fits a cell and drives straight", async () => {
    const w = await runHeadless({
      robot: micromouse(),
      world: { version: 1 },
      ms: 1500,
      inputs: [
        { step: 0, id: "l298n1:A", value: 0.4 },
        { step: 0, id: "l298n1:B", value: 0.4 },
      ],
    });
    const t = w.chassis.translation();
    expect(t.x).toBeGreaterThan(0.1);
    expect(Math.abs(t.z)).toBeLessThan(0.03);
    w.free();
  });
});

describe("navigation sandboxes", () => {
  it("are valid world specs", () => {
    for (const make of [followTrack, gpsPark, () => marsTerrain()])
      expect(() => worldSpec.parse(make())).not.toThrow();
  });

  it("the GPS park has its geographic origin and a goal zone per waypoint", () => {
    const park = worldSpec.parse(gpsPark());
    expect(park.geoOrigin).toBeDefined();
    expect(park.goals.map((g) => g.center)).toEqual(PARK_WAYPOINTS);
  });

  it("the Mars terrain is seeded, rough, and flat at the start", () => {
    const a = marsTerrain({ seed: 7 });
    expect(marsTerrain({ seed: 7 })).toEqual(a);
    expect(marsTerrain({ seed: 8 }).floor).not.toEqual(a.floor);
    const f = a.floor!;
    if (f.kind !== "heightfield") throw new Error("expected a heightfield");
    const max = Math.max(...f.heights);
    expect(max).toBeGreaterThan(0.02);
    expect(max).toBeLessThanOrEqual(0.036);
    // The grid point nearest the start (−1.3, 0) is at height 0.
    const n = f.rows,
      step = f.size[0] / (n - 1);
    const c = Math.round((-1.3 + 2) / step),
      r = Math.round(2 / step);
    expect(Math.abs(f.heights[r * n + c]!)).toBe(0);
  });

  it("the rocker-bogie drives across the rocks and holds its line", async () => {
    const inputs = ["l298n1:A", "l298n1:B"].map((id) => ({ step: 0, id, value: 0.6 }));
    const w = await runHeadless({ robot: rockerBogie(), world: marsTerrain(), ms: 4000, inputs });
    expect(w.chassis.translation().x).toBeGreaterThan(-0.6);
    expect(Math.abs(w.chassis.translation().z)).toBeLessThan(0.3);
    w.free();
  });
});
