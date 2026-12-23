import { StoredProject } from "@/features/projects/validate";
import { checkCircuit } from "@iotsprout/circuit";
import { describe, expect, it } from "vitest";
import { ROBOT_EXAMPLE_LIST, loadRobotExample } from "./examples";
import { existsSync, readFileSync } from "node:fs";
import { ROBOT_COURSES, ROBOT_TYPES } from "@iotsprout/robot/robot-types";
import { ROBOT_EXAMPLES } from "./samples";

describe("robot examples", () => {
  it("the picker list matches the examples, and each is a valid stored robot project", async () => {
    expect(ROBOT_EXAMPLE_LIST).toEqual(
      ROBOT_EXAMPLES.map(({ id, title, summary }) => ({ id, title, summary })),
    );
    for (const e of ROBOT_EXAMPLES) {
      const r = StoredProject.safeParse(e.project);
      expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
      expect(checkCircuit(e.project)).toEqual([]);
      const ids = e.project.wires.map((w) => w.id);
      expect(new Set(ids).size, `${e.id}: duplicate wire ids`).toBe(ids.length);
      expect(await loadRobotExample(e.id)).toBe(e.project);
    }
  });

  it("every robot type's starter example exists", () => {
    const ids = new Set(ROBOT_EXAMPLES.map((e) => e.id));
    for (const r of ROBOT_TYPES) if (r.example) expect(ids, r.id).toContain(r.example);
  });
});

describe("robot courses", () => {
  const ROOT = new URL("../../../../../content/courses/", import.meta.url).pathname;
  /** Robot names the solutions of a course's lessons use. */
  const taught = (slug: string) => {
    const { lessons } = JSON.parse(readFileSync(`${ROOT}${slug}/course.json`, "utf8")) as {
      lessons: string[];
    };
    return new Set(
      lessons.flatMap((l) => {
        const s = JSON.parse(readFileSync(`${ROOT}${slug}/${l}/solution.json`, "utf8"));
        return s.robot ? [s.robot.name as string] : [];
      }),
    );
  };

  it("lists only courses that exist", () => {
    for (const c of ROBOT_COURSES) expect(existsSync(`${ROOT}${c.slug}`), c.slug).toBe(true);
  });

  it("teaches every robot it lists with a lesson on that robot's starter", () => {
    const missing: string[] = [];
    for (const c of ROBOT_COURSES) {
      if (!existsSync(`${ROOT}${c.slug}`)) continue;
      const names = taught(c.slug);
      for (const id of c.robots) {
        const r = ROBOT_TYPES.find((t) => t.id === id)!;
        const name = ROBOT_EXAMPLES.find((e) => e.id === r.example)?.project.robot.name;
        if (!name || !names.has(name)) missing.push(`${c.slug}: ${id}`);
      }
    }
    expect(missing).toEqual([]);
  });

  // Starter-only robots: a ready sandbox, but no graded lesson yet (their pages say so).
  const STARTER_ONLY = ["W2", "W4", "W11"];

  it("gives every other robot type with a starter a course", () => {
    for (const r of ROBOT_TYPES)
      if (r.example && !STARTER_ONLY.includes(r.id)) expect(r.courses, r.id).not.toEqual([]);
    for (const id of STARTER_ONLY)
      expect(ROBOT_TYPES.find((r) => r.id === id)!.courses).toEqual([]);
  });
});
