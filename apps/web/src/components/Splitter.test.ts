import { describe, expect, it } from "vitest";
import { clampSize } from "./Splitter";

describe("clampSize", () => {
  it("keeps the size inside min and the parent minus the rest", () => {
    expect(clampSize(50, 160, 1000, 240)).toBe(160);
    expect(clampSize(900, 160, 1000, 240)).toBe(760);
    expect(clampSize(400.4, 160, 1000, 240)).toBe(400);
  });
});
