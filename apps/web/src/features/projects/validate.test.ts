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

  it("names files and imported projects", () => {
    expect(exportFileName("Traffic light #2")).toBe("traffic-light-2.sprout.json");
    expect(exportFileName("!!!")).toBe("project.sprout.json");
    expect(nameFromFileName("traffic-light.sprout.json")).toBe("traffic light");
    expect(nameFromFileName(".json")).toBe("Imported project");
  });
});
