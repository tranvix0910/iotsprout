import { describe, expect, it } from "vitest";
import { FLIGHT_TRACKS, trackSeries, unwrap, windowFrames } from "./FlightPanel";
import type { Frame } from "./frames";

const tel = (ms: number, heading: number, y: number, pitch = 0) =>
  ({
    ms,
    poses: new Float32Array(),
    telemetry: {
      step: ms,
      hash: 0,
      position: [0, y, 0],
      velocity: [0, 0.5, 0],
      angularVelocity: [0, 0, 0],
      heading,
      pitch,
      roll: 0,
      com: [0, 0, 0],
      inputs: {},
      sensors: [],
      vectors: [],
    },
  }) as unknown as Frame;

describe("flight panel", () => {
  it("unwraps a heading through ±180°", () => {
    expect(unwrap([170, 179, -179, -170])).toEqual([170, 179, 181, 190]);
    expect(unwrap([-170, -179, 179])).toEqual([-170, -179, -181]);
  });

  it("takes a rate from the change when telemetry has none", () => {
    const frames = [tel(0, 0, 0, 0), tel(1000, 0, 0, 10), tel(2000, 0, 0, 20)];
    const pitch = FLIGHT_TRACKS.find((t) => t.id === "pitch")!;
    expect(trackSeries(pitch, frames).r).toEqual([10, 10, 10]);
    const height = FLIGHT_TRACKS.find((t) => t.id === "height")!;
    expect(trackSeries(height, frames).r).toEqual([0.5, 0.5, 0.5]);
  });

  it("shows 3 s ahead of the cursor only while scrubbing", () => {
    const frames = Array.from({ length: 20 }, (_, i) => tel(i * 1000, 0, 0));
    expect(windowFrames(frames, 12_000, false).at(-1)!.ms).toBe(12_000);
    expect(windowFrames(frames, 12_000, true).at(-1)!.ms).toBe(15_000);
    expect(windowFrames(frames, 12_000, false)[0]!.ms).toBe(2000);
  });
});
