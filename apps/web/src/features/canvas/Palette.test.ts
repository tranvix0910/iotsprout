import { PARTS } from "@iotsprout/circuit";
import { describe, expect, it } from "vitest";
import { filterParts } from "./Palette";

describe("palette search", () => {
  it("lists a part whose type is the query first, then the rest in palette order", () => {
    const types = filterParts("diode").map((d) => d.type);
    expect(types[0]).toBe("diode");
    expect(types).toContain("photodiode-module");
  });

  it("finds every placeable part by its own type first", () => {
    for (const def of Object.values(PARTS).filter((d) => !d.board))
      expect(filterParts(def.type)[0]?.type).toBe(def.type);
  });

  it("matches every word, case-insensitively", () => {
    expect(filterParts("LCD i2c").map((d) => d.type)).toEqual(["lcd1602-i2c", "lcd2004-i2c"]);
  });
});

describe("palette sections", () => {
  it("keeps parts of one section together, so the list and keyboard order agree", () => {
    for (const q of ["diode", "sensor", "relay", "", "display"]) {
      const groups = filterParts(q).map((d) => d.group);
      const seen = groups.filter((g, i) => g !== groups[i - 1]);
      expect(new Set(seen).size).toBe(seen.length);
    }
  });
});
