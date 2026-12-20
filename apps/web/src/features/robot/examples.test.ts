import { StoredProject } from "@/features/projects/validate";
import { checkCircuit } from "@iotsprout/circuit";
import { describe, expect, it } from "vitest";
import { ROBOT_EXAMPLE_LIST, loadRobotExample } from "./examples";
import { ROBOT_TYPES } from "@iotsprout/robot/robot-types";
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
