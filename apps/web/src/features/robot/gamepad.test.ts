import { describe, expect, it } from "vitest";
import { CENTRED, channelMicros, deadband, gamepadSticks, keyboardSticks } from "./gamepad";

const pad = (axes: number[], buttons: boolean[] = []) => ({
  axes,
  buttons: buttons.map((pressed) => ({ pressed, touched: pressed, value: pressed ? 1 : 0 })),
});

describe("virtual RC transmitter", () => {
  it("maps sticks to AETR channel pulses", () => {
    expect(channelMicros(CENTRED)).toEqual([1500, 1500, 1000, 1500, 1000, 1000]);
    expect(
      channelMicros({ roll: 1, pitch: -1, yaw: 0.5, throttle: 1, arm: true, mode: false }),
    ).toEqual([2000, 1000, 2000, 1750, 2000, 1000]);
    // Out-of-range input is clamped like a stick's end stop.
    expect(channelMicros({ ...CENTRED, roll: 3 })[0]).toBe(2000);
  });

  it("reads held keys, springs back, and ramps the throttle", () => {
    let s = keyboardSticks(new Set(["KeyD", "ArrowUp", "KeyR"]), CENTRED, 0.5);
    expect(s).toMatchObject({ roll: 1, pitch: 1, yaw: 0 });
    expect(s.throttle).toBeCloseTo(0.4);
    s = keyboardSticks(new Set(), s, 0.5);
    expect(s).toMatchObject({ roll: 0, pitch: 0 });
    expect(s.throttle).toBeCloseTo(0.4); // the throttle stays put
    s = keyboardSticks(new Set(["KeyR"]), s, 10);
    expect(s.throttle).toBe(1);
    // Opposite keys cancel.
    expect(keyboardSticks(new Set(["KeyA", "KeyD"]), CENTRED, 0).roll).toBe(0);
  });

  it("reads a standard gamepad with a dead band and toggles switches once per press", () => {
    expect(deadband(0.03)).toBe(0);
    expect(deadband(1)).toBe(1);
    const held = { arm: false, mode: false };
    // Left stick fully up = full throttle; right stick right and up.
    let r = gamepadSticks(pad([0, -1, 1, -1], [true]), CENTRED, held);
    expect(r.sticks).toMatchObject({ roll: 1, pitch: 1, yaw: 0, throttle: 1, arm: true });
    // Still holding A: no second toggle.
    r = gamepadSticks(pad([0, 1, 0, 0], [true]), r.sticks, r.held);
    expect(r.sticks.arm).toBe(true);
    expect(r.sticks.throttle).toBe(0);
    r = gamepadSticks(pad([0, 1, 0, 0], [false]), r.sticks, r.held);
    r = gamepadSticks(pad([0, 1, 0, 0], [true]), r.sticks, r.held);
    expect(r.sticks.arm).toBe(false);
  });
});
