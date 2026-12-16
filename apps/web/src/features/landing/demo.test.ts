import { describe, expect, it } from "vitest";
import { DARK, applyPins, clock } from "./demo";

describe("landing demo", () => {
  it("follows the light pins and ignores others", () => {
    const lamps = applyPins(DARK, [
      { pin: "D10", high: true, ms: 1 },
      { pin: "D13", high: true, ms: 1 },
    ]);
    expect(lamps).toEqual({ red: false, yellow: false, green: true });
    expect(applyPins(lamps, [])).toBe(lamps);
    expect(
      applyPins(lamps, [
        { pin: "D10", high: false, ms: 2 },
        { pin: "D11", high: true, ms: 2 },
      ]),
    ).toEqual({ red: false, yellow: true, green: false });
  });

  it("formats simulated time", () => {
    expect(clock(0)).toBe("00:00.0");
    expect(clock(7_340)).toBe("00:07.3");
    expect(clock(125_000)).toBe("02:05.0");
  });
});
