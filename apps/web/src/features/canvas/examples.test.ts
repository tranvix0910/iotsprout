import { checkCircuit, Project } from "@iotsprout/circuit";
import { describe, expect, it } from "vitest";
import { EXAMPLES } from "./examples";

describe("examples", () => {
  it.each(EXAMPLES.map((e) => [e.id, e] as const))(
    "%s is a valid circuit with no warnings",
    (_, e) => {
      expect(() => Project.parse(e.project)).not.toThrow();
      expect(checkCircuit(e.project)).toEqual([]);
      expect(e.hex.startsWith(":")).toBe(true);
    },
  );
});
