import { ROBOT_SPEC_VERSION, robotSpec, twoWheelCar } from "@iotsprout/robot";
import { lineTrack } from "@iotsprout/world/spec";
import { describe, expect, it } from "vitest";
import { EXAMPLES } from "../examples/examples";
import { emptyProject } from "../canvas/store";
import { exportFileName, nameFromFileName, parseProjectFile } from "./validate";

describe("project files", () => {
  it("round-trips every example through export and import", () => {
    for (const e of EXAMPLES) {
      const r = parseProjectFile(JSON.stringify(e.project, null, 2));
      expect(r).toEqual({ ok: true, project: e.project });
    }
  });

  it("explains what is wrong with a bad file", () => {
    expect(parseProjectFile("{nope")).toEqual({
      ok: false,
      errors: ["The file is not valid JSON."],
    });
    const r = parseProjectFile(
      JSON.stringify({ ...emptyProject(), parts: [{ id: "x", type: "warp-core", x: 0, y: 0 }] }),
    );
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors).toEqual(['parts.0.type: Unknown part type "warp-core"']);
    expect(parseProjectFile("x".repeat(600 * 1024)).ok).toBe(false);
  });

  it("stores a robot and its sandbox next to the circuit, and upgrades old robots", () => {
    const robot = robotSpec.parse(twoWheelCar());
    const project = { ...emptyProject(), robot, world: lineTrack() };
    const r = parseProjectFile(JSON.stringify(project));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project.robot).toEqual(robot);
    expect(r.project.world?.floor.lines).toHaveLength(1);
    // Saved again, it reads back the same.
    expect(parseProjectFile(JSON.stringify(r.project))).toEqual(r);

    // A robot saved with the provisional v1 spec is migrated on load.
    const v1 = { version: 1, chassis: { size: [0.2, 0.03, 0.12], mass: 0.4 } };
    const old = parseProjectFile(JSON.stringify({ ...emptyProject(), robot: v1 }));
    expect(old.ok && old.project.robot?.version).toBe(ROBOT_SPEC_VERSION);

    const bad = parseProjectFile(
      JSON.stringify({
        ...emptyProject(),
        robot: { ...robot, joints: [{ ...robot.joints[0], child: "ghost" }] },
      }),
    );
    expect(!bad.ok && bad.errors).toContain('robot.joints.0.child: Unknown body "ghost"');
  });

  it("names files and imported projects", () => {
    expect(exportFileName("Traffic light #2")).toBe("traffic-light-2.sprout.json");
    expect(exportFileName("!!!")).toBe("project.sprout.json");
    expect(nameFromFileName("traffic-light.sprout.json")).toBe("traffic light");
    expect(nameFromFileName(".json")).toBe("Imported project");
  });
});
