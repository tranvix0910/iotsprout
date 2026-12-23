import type { WorldSpecInput } from "../worldSpec";

/**
 * An oval line-following track: two 1.2 m straights joined by half circles of 0.5 m radius,
 * in 19 mm black tape on a light floor. The robot starts on the bottom straight facing +x.
 */
export function lineTrack(): WorldSpecInput {
  const r = 0.5,
    half = 0.6,
    n = 24;
  const points: [number, number][] = [];
  // Bottom straight (z = +r) left to right, right bend, top straight back, left bend.
  for (let i = 0; i <= n; i++) {
    const a = Math.PI / 2 - (Math.PI * i) / n;
    points.push([half + r * Math.cos(a), r * Math.sin(a)]);
  }
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 - (Math.PI * i) / n;
    points.push([-half + r * Math.cos(a), r * Math.sin(a)]);
  }
  return {
    version: 1,
    name: "Line track",
    floor: { kind: "flat", size: [3, 2], lines: [{ points, closed: true }] },
    spawn: { position: [0, r], heading: 0 },
    goals: [{ id: "start", center: [0, r], halfSize: [0.1, 0.1] }],
  };
}
