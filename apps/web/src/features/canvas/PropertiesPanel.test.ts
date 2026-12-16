import { analogPart } from "@iotsprout/circuit";
import { describe, expect, it } from "vitest";
import { RESISTOR_VALUES } from "./PropertiesPanel";

describe("resistor picker", () => {
  it("offers the same values as the analog resistor's presets, including 22 kΩ and 1 MΩ", () => {
    expect(RESISTOR_VALUES).toEqual(analogPart("resistor")!.presets!.resistance!.values);
    expect(RESISTOR_VALUES).toContain(22_000);
    expect(RESISTOR_VALUES).toContain(1_000_000);
  });
});
