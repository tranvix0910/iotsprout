import { describe, expect, it } from "vitest";
import { parseProject, Project, serializeProject } from "./schema";
import { blinkCircuit } from "./testing";

describe("project schema", () => {
  it("round-trips through JSON", () => {
    const p = blinkCircuit();
    expect(parseProject(serializeProject(p))).toEqual(p);
  });

  it("fills defaults", () => {
    const p = parseProject(
      JSON.stringify({
        version: 1,
        board: "arduino-uno",
        code: "",
        parts: [{ id: "a", type: "led", x: 1, y: 2 }],
        wires: [],
      }),
    );
    expect(p.parts[0]).toEqual({ id: "a", type: "led", x: 1, y: 2, rotation: 0, props: {} });
  });

  it("rejects other versions and bad rotations", () => {
    expect(() => Project.parse({ ...blinkCircuit(), version: 2 })).toThrow();
    const p = blinkCircuit();
    expect(() => Project.parse({ ...p, parts: [{ ...p.parts[0], rotation: 45 }] })).toThrow();
  });

  it("names duplicate part ids and wires to missing parts", () => {
    const p = blinkCircuit();
    const bad = {
      ...p,
      parts: [...p.parts, { ...p.parts[1]! }],
      wires: [...p.wires, { ...p.wires[0]!, id: "x", to: { part: "ghost", pin: "1" } }],
    };
    const res = Project.safeParse(bad);
    expect(res.success).toBe(false);
    const msgs = res.error?.issues.map((i) => i.message) ?? [];
    expect(msgs).toContain('Duplicate part id "r1"');
    expect(msgs).toContain('Wire x points to unknown part "ghost"');
  });
});
