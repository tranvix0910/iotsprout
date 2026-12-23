import { checkWorld } from "@iotsprout/grader/world";
import { worldSpec } from "@iotsprout/world/spec";
import { World, initPhysics } from "@iotsprout/world";
import { beforeAll, describe, expect, it } from "vitest";
import { buildCar } from "../builder/fixtures";
import {
  SAMPLE_WORLDS,
  move,
  parseScript,
  place,
  remove,
  setScript,
  setTerrain,
  setWind,
} from "./edit";

beforeAll(() => initPhysics());
const empty = () => worldSpec.parse(SAMPLE_WORLDS[0]!.make());

describe("World Editor edits", () => {
  it("places every kind of item with valid defaults", () => {
    let w = empty();
    w = place(w, "line", [
      [0, 0],
      [0.5, 0.2],
      [1, 0],
    ]);
    w = place(w, "wall", [
      [-1, -1],
      [1, -1],
    ]);
    for (const tool of ["obstacle", "movable", "goal", "ramp", "gate", "light", "sign"] as const)
      w = place(w, tool, [[0.3, 0.3]]);
    w = place(w, "water", [[1, 1]]);
    w = place(w, "spawn", [[-1, 0]]);
    expect(w.floor.lines[0]!.smooth).toBe(true);
    expect(
      [w.walls, w.obstacles, w.movables, w.goals, w.ramps, w.gates].map((l) => l.length),
    ).toEqual([1, 1, 1, 1, 1, 1]);
    expect(w.signals.map((s) => s.kind)).toEqual(["light", "sign"]);
    expect(w.water?.area).toEqual([
      [0.5, 0.5],
      [1.5, 1.5],
    ]);
    expect(w.spawn.position).toEqual([-1, 0]);
    expect(() => place(w, "wall", [[0, 0]])).toThrow("two points");
    // Ids stay unique as items are added.
    expect(place(w, "goal", [[0, 0]]).goals.map((g) => g.id)).toEqual(["goal1", "goal2"]);
    // Every item builds in Rapier.
    const world = new World(buildCar().robot, w);
    world.run(5);
    world.free();
  });

  it("moves and removes items", () => {
    let w = place(place(empty(), "goal", [[0, 0]]), "wall", [
      [0, 0],
      [1, 0],
    ]);
    w = move(w, { kind: "goals", index: 0 }, [0.5, 0.5]);
    expect(w.goals[0]!.center).toEqual([0.5, 0.5]);
    w = move(w, { kind: "walls", index: 0 }, [0, 1]);
    expect([w.walls[0]!.from, w.walls[0]!.to]).toEqual([
      [0, 1],
      [1, 1],
    ]);
    w = remove(w, { kind: "walls", index: 0 });
    expect(w.walls).toEqual([]);
  });

  it("terrain, wind and signal scripts", () => {
    const hills = setTerrain(empty(), "hills", 0.05);
    expect(hills.floor.kind).toBe("heightfield");
    if (hills.floor.kind !== "heightfield") throw new Error();
    expect(Math.max(...hills.floor.heights)).toBeGreaterThan(0.02);
    expect(setTerrain(hills, "flat").floor.kind).toBe("flat");
    expect(setWind(empty(), { x: 2, z: 0, gust: 1 }).wind).toEqual({
      velocity: [2, 0, 0],
      gust: 1,
    });
    expect(setWind(empty(), undefined).wind).toBeUndefined();
    expect(parseScript("red 5, green 4.5, yellow 1")).toEqual([
      { color: "#dc2626", ms: 5000, label: "" },
      { color: "#16a34a", ms: 4500, label: "" },
      { color: "#facc15", ms: 1000, label: "" },
    ]);
    expect(() => parseScript("purple 3")).toThrow("colour and seconds");
    const lit = setScript(place(empty(), "light", [[0, 0]]), 0, "green 2, red 2");
    expect(lit.signals[0]!.script.map((p) => p.ms)).toEqual([2000, 2000]);
  });

  it("every sample world parses", () => {
    for (const s of SAMPLE_WORLDS) expect(worldSpec.safeParse(s.make()).success, s.id).toBe(true);
  });

  it("the built car drives into a goal in an edited world", async () => {
    let w = place(empty(), "goal", [[0.6, 0]]);
    w = place(w, "wall", [
      [1.2, -1],
      [1.2, 1],
    ]);
    const r = await checkWorld({
      robot: buildCar().robot,
      world: w,
      rules: [{ type: "reachZone", zone: "goal1" }, { type: "noCollision" }],
      ms: 1500,
      inputs: [
        { step: 0, id: "l298n1:A", value: 0.8 },
        { step: 0, id: "l298n1:B", value: 0.8 },
        { step: 1100, id: "l298n1:A", value: 0 },
        { step: 1100, id: "l298n1:B", value: 0 },
      ],
    });
    expect(r.passed, r.results.map((x) => x.reason).join("; ")).toBe(true);
  });
});
