import { parseDiagram } from "@iotsprout/content/blocks";
import { ROBOT_GROUPS, ROBOT_TYPES } from "@iotsprout/robot/robot-types";
import { describe, expect, it } from "vitest";

describe("robot page physics and diagrams", () => {
  it("every robot page gets a diagram that parses", () => {
    for (const r of ROBOT_TYPES)
      expect(() => parseDiagram(r.diagram ?? ROBOT_GROUPS[r.group].diagram), r.id).not.toThrow();
  });

  it("robots the wheeled or drone group text does not describe have their own text", () => {
    // The group text talks about differential drive or rotor thrust, which is wrong for these.
    for (const id of ["W9", "W10", "W15", "R11", "D2", "D8", "D9", "D10", "D11"]) {
      const r = ROBOT_TYPES.find((t) => t.id === id)!;
      expect(r.physics, id).toBeTruthy();
      expect(r.diagram, id).toBeTruthy();
    }
    expect(ROBOT_TYPES.find((t) => t.id === "W9")!.physics).toMatch(/inverted pendulum/);
  });
});
