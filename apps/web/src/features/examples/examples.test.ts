import { checkCircuit, Project } from "@iotsprout/circuit";
import { describe, expect, it } from "vitest";
import { EXAMPLES } from "./examples";

describe("starter examples", () => {
  it("has the 8 starter examples", () => {
    expect(EXAMPLES.map((e) => e.title)).toEqual([
      "Blink",
      "Button",
      "Fade",
      "Serial",
      "Potentiometer",
      "Servo",
      "Buzzer melody",
      "Traffic light",
    ]);
  });

  it.each(EXAMPLES.map((e) => [e.id, e] as const))(
    "%s is a valid circuit with code and no warnings",
    (_, e) => {
      expect(() => Project.parse(e.project)).not.toThrow();
      expect(checkCircuit(e.project)).toEqual([]);
      expect(e.project.code).toMatch(/void setup\(\)/);
      expect(e.project.code).toMatch(/void loop\(\)/);
    },
  );
});
