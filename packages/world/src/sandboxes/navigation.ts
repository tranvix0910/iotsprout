import { Rng } from "../rng";
import type { WorldSpecInput } from "../worldSpec";

/*
 * Sandboxes for the navigation lessons (A5–A7, W8). Frames as in worldSpec.ts: [x, z] on the
 * floor, +x east and −z north for GPS.
 *
 * Known limits: the walker stops at the end of its path and never reacts to the robot; the park
 * is flat (no slopes or GPS multipath near the trees); the Mars terrain is a single heightfield of
 * smooth bumps, without loose sand, sinkage or loose rocks.
 */

/**
 * A5: a 3 × 2 m floor with tape marks at the start and a 5 cm target circle at (1, −0.5): one
 * metre ahead and half a metre to the left of a robot that starts at the origin facing +x.
 */
export function odometryFloor(): WorldSpecInput {
  return {
    version: 1,
    name: "Odometry floor",
    floor: {
      kind: "flat",
      size: [3, 2],
      color: "#ececec",
      lines: [
        // A cross at the start and one at the target, so the learner can see both.
        {
          points: [
            [-0.06, 0],
            [0.06, 0],
          ],
          width: 0.01,
          color: "#3b82f6",
        },
        {
          points: [
            [0, -0.06],
            [0, 0.06],
          ],
          width: 0.01,
          color: "#3b82f6",
        },
        {
          points: [
            [0.94, -0.5],
            [1.06, -0.5],
          ],
          width: 0.01,
          color: "#dc2626",
        },
        {
          points: [
            [1, -0.56],
            [1, -0.44],
          ],
          width: 0.01,
          color: "#dc2626",
        },
      ],
    },
    spawn: { position: [0, 0], heading: 0 },
    goals: [{ id: "target", center: [1, -0.5], radius: 0.05, color: "#dc2626" }],
  };
}

/** The scripted target's path in followTrack (also for tests and the grader's path rule). */
export const FOLLOW_PATH: [number, number][] = [
  [0.4, 0],
  [1.6, 0],
  [2.2, -0.4],
  [2.6, -1.1],
];

/**
 * A6: a 4 × 3 m floor where a box the size of a person's lower legs (16 × 30 × 30 cm) walks
 * away from the robot at 0.2 m/s: 1.2 m straight on, then a gentle left curve. It stops at the
 * end of its path (no loop). The robot starts 40 cm behind it.
 */
export function followTrack(): WorldSpecInput {
  return {
    version: 1,
    name: "Follow the walker",
    floor: { kind: "flat", size: [6, 4], color: "#e7e5e4" },
    scripted: [
      {
        id: "walker",
        shape: "box",
        size: [0.16, 0.3, 0.3],
        path: FOLLOW_PATH,
        y: 0.15,
        speed: 0.2,
        loop: false,
        color: "#f97316",
      },
    ],
    spawn: { position: [-0.08, 0], heading: 0 },
  };
}

/** Waypoints of gpsPark as floor points: north-east, then north-west, then back south-east. */
export const PARK_WAYPOINTS: [number, number][] = [
  [3, -4],
  [-2, -6],
  [1, -1],
];

/**
 * A7: a 16 × 16 m park with a geographic origin (a lawn in Paris's Champ de Mars) and three
 * waypoint zones of 1 m radius. A few benches and trees stand between them, away from the
 * straight lines between the waypoints.
 */
export function gpsPark(): WorldSpecInput {
  return {
    version: 1,
    name: "GPS park",
    floor: { kind: "flat", size: [16, 16], color: "#7fb069", friction: 0.9 },
    geoOrigin: { lat: 48.8556, lon: 2.2986, alt: 35 },
    obstacles: [
      { shape: "cylinder", radius: 0.25, height: 2, position: [-4, 1, 2], color: "#5d4037" },
      { shape: "cylinder", radius: 0.3, height: 2, position: [5, 1, -7], color: "#5d4037" },
      { shape: "box", size: [1.5, 0.45, 0.5], position: [4, 0.225, 2], color: "#8d6e63" },
    ],
    goals: PARK_WAYPOINTS.map((center, i) => ({
      id: `wp${i + 1}`,
      center,
      radius: 1,
      color: "#facc15",
    })),
    spawn: { position: [0, 0], heading: 90 },
  };
}

export interface MarsOptions {
  /** Side of the square terrain, m. */
  size?: number;
  /** Grid points per side (≤ 256). */
  points?: number;
  seed?: number;
  /** Height of the tallest rocks, m. */
  rocks?: number;
}

/**
 * W8: rough Mars-like terrain as a heightfield. Two octaves of seeded value noise give gentle
 * dunes (±1.5 cm), and seeded rocks (smooth bumps of radius 4–9 cm, up to `rocks` high) are
 * scattered over it, except in a 50 cm circle around the start and the path's first metre.
 * A rocker-bogie climbs rocks up to about its wheel radius; a 4-wheeled car rocks and lifts
 * wheels on the same field. Goal zone "finish" is 2 m ahead of the start.
 */
export function marsTerrain({
  size = 4,
  points = 129,
  seed = 7,
  rocks = 0.035,
}: MarsOptions = {}): WorldSpecInput {
  const rng = new Rng(seed);
  const n = points;
  const step = size / (n - 1);
  // Value noise: random heights on a coarse grid, smoothly interpolated.
  const octave = (cells: number, amp: number) => {
    const g = Array.from({ length: (cells + 1) ** 2 }, () => (rng.next() * 2 - 1) * amp);
    return (u: number, v: number) => {
      const x = u * cells,
        y = v * cells;
      const i = Math.min(cells - 1, Math.floor(x)),
        j = Math.min(cells - 1, Math.floor(y));
      const fx = x - i,
        fy = y - j;
      const s = (t: number) => t * t * (3 - 2 * t);
      const at = (a: number, b: number) => g[a * (cells + 1) + b]!;
      const top = at(i, j) + (at(i + 1, j) - at(i, j)) * s(fx);
      const bot = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * s(fx);
      return top + (bot - top) * s(fy);
    };
  };
  const dunes = [octave(4, 0.01), octave(12, 0.005)];
  const start: [number, number] = [-size / 2 + 0.7, 0];
  const field: { x: number; z: number; r: number; h: number }[] = [];
  for (let k = 0; k < Math.round(size * size * 3); k++) {
    const x = (rng.next() - 0.5) * size,
      z = (rng.next() - 0.5) * size;
    const r = 0.04 + rng.next() * 0.05;
    const h = rocks * (0.4 + 0.6 * rng.next());
    const near = Math.hypot(x - start[0], z - start[1]) < 0.5 + r;
    const onRunway = x - start[0] > 0 && x - start[0] < 1 && Math.abs(z) < 0.12 + r;
    if (!near && !onRunway) field.push({ x, z, r, h });
  }
  const heights: number[] = [];
  // Row r runs along z, column c along x (as world.ts builds the Rapier heightfield and Scene3D
  // the mesh; world.test.ts checks it).
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const x = -size / 2 + c * step,
        z = -size / 2 + r * step;
      let h = dunes.reduce((s, o) => s + o(c / (n - 1), r / (n - 1)), 0);
      for (const rock of field) {
        const d = Math.hypot(x - rock.x, z - rock.z) / rock.r;
        if (d < 1) h = Math.max(h, rock.h * 0.5 * (1 + Math.cos(Math.PI * d)));
      }
      // Flat around the start so the robot is placed level.
      const s = Math.hypot(x - start[0], z - start[1]);
      if (s < 0.35) h *= Math.max(0, (s - 0.2) / 0.15);
      heights.push(Math.round(h * 1e4) / 1e4);
    }
  return {
    version: 1,
    name: `Mars rock field (seed ${seed})`,
    floor: {
      kind: "heightfield",
      size: [size, size],
      rows: n,
      cols: n,
      heights,
      color: "#b5652d",
      friction: 0.9,
    },
    // A low rock rim around the field, so a rover that misses the finish stops at the edge
    // instead of falling off the heightfield.
    walls: [
      [-size / 2, -size / 2, size / 2, -size / 2],
      [size / 2, -size / 2, size / 2, size / 2],
      [size / 2, size / 2, -size / 2, size / 2],
      [-size / 2, size / 2, -size / 2, -size / 2],
    ].map(([x0, z0, x1, z1]) => ({
      from: [x0!, z0!] as [number, number],
      to: [x1!, z1!] as [number, number],
      height: 0.3,
      thickness: 0.1,
      color: "#8a4b22",
    })),
    spawn: { position: start, heading: 0 },
    goals: [{ id: "finish", center: [start[0] + 2, 0], halfSize: [0.15, 0.6], color: "#16a34a" }],
  };
}
