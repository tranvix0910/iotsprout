import type { PhysicsTelemetry } from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { availableSeries, bodyPose, FrameLog, MarkLog, seriesValue } from "./frames";

const tel = (x: number, extra: Partial<PhysicsTelemetry> = {}): PhysicsTelemetry => ({
  step: x,
  hash: 0,
  position: [x, 0.03, 0],
  velocity: [3, 0, 4],
  angularVelocity: [0, 0, 0],
  heading: 10,
  pitch: 1,
  roll: 2,
  com: [x, 0.03, 0],
  inputs: { "drv1:A": 0.5 },
  sensors: [
    { part: "sonar1", kind: "sonar", from: [0, 0, 0], to: [0.4, 0, 0], hit: true, range: 0.4 },
    { part: "line1", kind: "line", from: [0, 0, 0], to: [0, 0, 0], hit: false },
  ],
  vectors: [],
  ...extra,
});

describe("FrameLog", () => {
  it("finds the frame at a time, keeps a capped history and builds the trail", () => {
    const log = new FrameLog(5);
    for (let i = 0; i < 8; i++)
      log.push({ ms: i * 16, poses: new Float32Array(7), telemetry: tel(i) });
    expect(log.frames).toHaveLength(5);
    expect(log.frames[0]!.ms).toBe(48);
    expect(log.at(70)!.ms).toBe(64);
    expect(log.at(0)!.ms).toBe(48); // before the history: the oldest frame
    expect(log.latest!.ms).toBe(112);
    expect(log.trail(80)).toEqual([3, 0.032, 0, 4, 0.032, 0, 5, 0.032, 0]);
    expect(log.trail(Infinity, 2)).toEqual([3, 0.032, 0, 6, 0.032, 0, 7, 0.032, 0]);
  });

  it("reads poses and plot series", () => {
    const poses = new Float32Array([0, 0, 0, 0, 0, 0, 1, 1, 2, 3, 0, 0, 0, 1]);
    expect(bodyPose(poses, 1).position).toEqual([1, 2, 3]);
    const t = tel(0);
    expect(seriesValue(t, "speed")).toBe(5);
    expect(seriesValue(t, "input:drv1:A")).toBe(0.5);
    expect(seriesValue(t, "sensor:sonar1")).toBe(0.4);
    expect(seriesValue(t, "input:none")).toBeNaN();
    expect(availableSeries(t).map((s) => s.id)).toEqual([
      "speed",
      "heading",
      "pitch",
      "roll",
      "height",
      "input:drv1:A",
      "sensor:sonar1",
    ]);
  });
});

describe("MarkLog", () => {
  it("rebuilds strokes from increments and cuts them at a time", () => {
    const log = new MarkLog();
    const mark = (id: number, points: number[]) =>
      tel(0, { marks: [{ tool: "pen", kind: "pen", width: 0.001, strokes: [{ id, points }] }] });
    log.add(mark(0, [0, 0, 0, 10, 1, 0, 0, 20]));
    log.add(mark(0, [2, 0, 0, 30]));
    log.add(mark(1, [5, 0, 5, 40]));
    const all = log.until();
    expect(all[0]!.strokes).toEqual([
      [0, 0, 0, 10, 1, 0, 0, 20, 2, 0, 0, 30],
      [5, 0, 5, 40],
    ]);
    expect(log.until(25)[0]!.strokes).toEqual([[0, 0, 0, 10, 1, 0, 0, 20]]);
    expect(log.until(5)[0]!.strokes).toEqual([]);
    const v = log.version;
    log.reset();
    expect(log.version).toBeGreaterThan(v);
    expect(log.until()).toEqual([]);
  });
});
