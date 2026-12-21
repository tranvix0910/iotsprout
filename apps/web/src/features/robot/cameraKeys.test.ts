import { describe, expect, it } from "vitest";
import { orbitKey } from "./cameraKeys";
import { RC_KEYS } from "./gamepad";
import { CAMERA_KEYS } from "./cameraKeys";

const len = (v: number[]) => Math.hypot(...v);

describe("keyboard camera", () => {
  it("turns, tilts and zooms around the target", () => {
    const start: [number, number, number] = [0, 1, 2];
    const turned = orbitKey("KeyL", start)!;
    expect(len(turned)).toBeCloseTo(len(start));
    expect(turned[0]).toBeGreaterThan(0);
    expect(turned[1]).toBeCloseTo(start[1]);
    expect(orbitKey("KeyI", start)![1]).toBeGreaterThan(start[1]);
    expect(len(orbitKey("KeyU", start)!)).toBeLessThan(len(start));
    expect(len(orbitKey("KeyO", start)!)).toBeGreaterThan(len(start));
  });

  it("never goes below the ground and ignores other keys", () => {
    let o: [number, number, number] = [0, 0.3, 2];
    for (let i = 0; i < 40; i++) o = orbitKey("KeyK", o)!;
    expect(o[1]).toBeGreaterThan(0);
    expect(orbitKey("KeyW", o)).toBeUndefined();
  });

  it("shares no key with the RC transmitter", () => {
    for (const k of CAMERA_KEYS) expect(RC_KEYS.has(k)).toBe(false);
  });
});
