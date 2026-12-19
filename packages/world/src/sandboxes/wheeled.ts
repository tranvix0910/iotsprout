import type { WorldSpecInput } from "../worldSpec";

/*
 * Sandboxes for the wheeled robots and self-driving lessons (T15.13): line tracks from easy to
 * hard, an obstacle room, a corridor for wall following, a living room for the robot vacuum and
 * a warehouse with RFID tags on the floor. Sizes are metres; the floor is light, lines are
 * 19 mm black tape (a 3/4 inch electrical tape), walls 15 cm high unless said otherwise.
 */

type P = [number, number];

const wall = (from: P, to: P, height = 0.15) => ({ from, to, height, thickness: 0.02 });

/** Four walls around a w × d room centred on the origin. */
const box = (w: number, d: number) => {
  const x = w / 2,
    z = d / 2;
  return [
    wall([-x, -z], [x, -z]),
    wall([x, -z], [x, z]),
    wall([x, z], [-x, z]),
    wall([-x, z], [-x, -z]),
  ];
};

/**
 * A closed rounded rectangle: straights between corner centres (±hx, ±hz) and quarter circles of
 * radius r, walked clockwise in the x–z plane from the bottom straight (z = hz + r).
 */
function roundedRect(hx: number, hz: number, r: number): P[] {
  const points: P[] = [];
  const corners: [number, number, number][] = [
    [hx, hz, Math.PI / 2],
    [hx, -hz, 0],
    [-hx, -hz, -Math.PI / 2],
    [-hx, hz, Math.PI],
  ];
  for (const [cx, cz, a0] of corners)
    for (let i = 0; i <= 8; i++) {
      const a = a0 - (Math.PI / 2) * (i / 8);
      points.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
    }
  return points;
}

/**
 * Easy: a rounded rectangle, 2 m × 1.2 m with 0.4 m corner radii. Long straights and gentle
 * bends a two-eye bang-bang follower takes at moderate speed. Start on the bottom straight.
 */
export function lineEasy(): WorldSpecInput {
  const r = 0.4,
    hz = 0.2;
  const points = roundedRect(0.6, hz, r);
  return {
    version: 1,
    name: "Line track: easy",
    floor: { kind: "flat", size: [3, 2.2], lines: [{ points, closed: true }] },
    spawn: { position: [-0.3, hz + r], heading: 0 },
    goals: [{ id: "finish", center: [-0.3, -(hz + r)], radius: 0.12 }],
  };
}

/**
 * Medium: a smooth closed S-loop with bends down to ~25 cm radius, the track of the first
 * line-follower lesson. Start on the top straight facing +x.
 */
export function lineMedium(): WorldSpecInput {
  return {
    version: 1,
    name: "Line track: medium",
    floor: {
      kind: "flat",
      size: [3, 2],
      lines: [
        {
          points: [
            [-0.9, 0.6],
            [0, 0.6],
            [0.9, 0.6],
            [1.2, 0.1],
            [0.9, -0.5],
            [0.25, -0.2],
            [-0.4, -0.55],
            [-1.1, -0.3],
            [-1.2, 0.25],
          ],
          closed: true,
          smooth: true,
        },
      ],
    },
    spawn: { position: [0, 0.6], heading: 0 },
    goals: [{ id: "finish", center: [0.25, -0.2], radius: 0.12 }],
  };
}

/**
 * Hard: tight hairpins (about 15 cm radius) and a zig-zag, where a bang-bang follower at speed
 * overshoots and a PID follower on five eyes keeps up. Open line from start to finish.
 */
export function lineHard(): WorldSpecInput {
  return {
    version: 1,
    name: "Line track: hard",
    floor: {
      kind: "flat",
      size: [3.2, 2.2],
      lines: [
        {
          points: [
            [-1.3, 0.8],
            [-0.6, 0.8],
            [-0.3, 0.75],
            [-0.2, 0.5],
            [-0.4, 0.3],
            [-0.6, 0.1],
            [-0.45, -0.15],
            [-0.1, -0.1],
            [0.15, 0.15],
            [0.4, -0.1],
            [0.65, 0.15],
            [0.9, -0.1],
            [1.15, -0.2],
            [1.3, -0.45],
            [1.1, -0.75],
            [0.6, -0.8],
            [-0.2, -0.75],
            [-0.9, -0.8],
          ],
          smooth: true,
        },
      ],
    },
    spawn: { position: [-1.2, 0.8], heading: 0 },
    goals: [{ id: "finish", center: [-0.85, -0.8], radius: 0.1 }],
  };
}

/**
 * A 3 × 3 m walled room with boxes and posts to wander around without touching. The robot
 * starts near one wall facing into the room.
 */
export function obstacleRoom(): WorldSpecInput {
  const b = (x: number, z: number, sx: number, sz: number, color = "#b45309") => ({
    shape: "box" as const,
    size: [sx, 0.15, sz] as [number, number, number],
    position: [x, 0.075, z] as [number, number, number],
    color,
  });
  const post = (x: number, z: number) => ({
    shape: "cylinder" as const,
    radius: 0.05,
    height: 0.2,
    position: [x, 0.1, z] as [number, number, number],
    color: "#64748b",
  });
  return {
    version: 1,
    name: "Obstacle room",
    floor: { kind: "flat", size: [3.4, 3.4] },
    walls: box(3, 3),
    obstacles: [
      b(0.6, -0.5, 0.3, 0.3),
      b(-0.4, 0.7, 0.4, 0.2),
      b(0.9, 0.8, 0.2, 0.4, "#0e7490"),
      b(-0.9, -0.9, 0.3, 0.3, "#0e7490"),
      post(0, 0),
      post(-0.6, -0.2),
      post(0.3, 1.0),
    ],
    spawn: { position: [-1.1, 0.2], heading: 0 },
    goals: [{ id: "room", center: [0, 0], halfSize: [1.5, 1.5], color: "#94a3b8" }],
  };
}

/**
 * A corridor for wall following: the robot keeps a wall on its right at about 15 cm. The wall
 * runs 1.6 m, turns left 90°, and runs 1 m to the finish. The left side is open.
 */
export function corridor(): WorldSpecInput {
  return {
    version: 1,
    name: "Wall-following corridor",
    floor: { kind: "flat", size: [3, 3] },
    walls: [
      // The right-hand wall: along +x at z = 0.35, then up (−z) at x = 0.85.
      wall([-1.2, 0.35], [0.85, 0.35]),
      wall([0.85, 0.35], [0.85, -1.2]),
    ],
    spawn: { position: [-1, 0.2], heading: 0 },
    goals: [
      { id: "corner", center: [0.45, 0.2], radius: 0.15 },
      { id: "finish", center: [0.7, -0.8], radius: 0.15 },
    ],
  };
}

/**
 * A 3 × 2.4 m living room for the robot vacuum: a sofa along one wall, a coffee table and an
 * armchair on legs it can pass under or bump, and an open edge on the far right where the floor
 * ends at the top of the stairs (cliff sensors must stop it there), between two banisters. Goal zone `floor` is the
 * area to clean, for the `coverage` rule.
 */
export function livingRoom(): WorldSpecInput {
  const leg = (x: number, z: number) => ({
    shape: "cylinder" as const,
    radius: 0.02,
    height: 0.4,
    position: [x, 0.2, z] as [number, number, number],
    color: "#78350f",
  });
  return {
    version: 1,
    name: "Living room",
    // The floor stops at x = 1.5; the room's right side is the stairwell, with no wall.
    floor: { kind: "flat", size: [3, 2.4], color: "#e7d9c3" },
    walls: [
      wall([-1.5, -1.2], [1.5, -1.2], 0.3),
      wall([-1.5, 1.2], [1.5, 1.2], 0.3),
      wall([-1.5, -1.2], [-1.5, 1.2], 0.3),
      // Banisters at both ends of the stairwell edge; the middle 1.6 m is open.
      wall([1.5, -1.2], [1.5, -0.8], 0.3),
      wall([1.5, 0.8], [1.5, 1.2], 0.3),
    ],
    obstacles: [
      // Sofa against the top wall, with a gap to the left wall a robot can leave by.
      {
        shape: "box",
        size: [1.2, 0.35, 0.45],
        position: [-0.2, 0.175, -0.955],
        color: "#475569",
      },
      // Coffee table top (high enough to drive under) on four legs.
      {
        shape: "box",
        size: [0.6, 0.03, 0.4],
        position: [-0.3, 0.415, 0.1],
        color: "#92400e",
      },
      leg(-0.57, -0.07),
      leg(-0.03, -0.07),
      leg(-0.57, 0.27),
      leg(-0.03, 0.27),
      // Armchair.
      { shape: "box", size: [0.5, 0.3, 0.5], position: [0.8, 0.15, 0.8], color: "#475569" },
    ],
    spawn: { position: [-1.1, 0.7], heading: 0 },
    goals: [
      { id: "floor", center: [-0.1, 0.1], halfSize: [1.35, 0.95], color: "#d6c4a8" },
      { id: "dock", center: [-1.3, 0.7], radius: 0.12 },
    ],
  };
}

/**
 * A 4 × 3 m warehouse: two shelf rows, a painted aisle loop the AGV follows, and an RFID tag on
 * the line at each station (A, B, C) plus one at the depot. Station goal zones sit over the
 * tags for `reachZone`. UIDs are what an RC522 sketch prints.
 */
export const WAREHOUSE_TAGS = {
  depot: "D0D0D0D0",
  A: "A1A1A1A1",
  B: "B2B2B2B2",
  C: "C3C3C3C3",
} as const;

export function warehouse(): WorldSpecInput {
  const shelf = (x: number, z: number) => ({
    shape: "box" as const,
    size: [1.4, 0.4, 0.3] as [number, number, number],
    position: [x, 0.2, z] as [number, number, number],
    color: "#a16207",
  });
  // The aisle: a rounded rectangle around the two shelf rows, driven clockwise from the depot.
  const r = 0.3,
    hx = 1.2,
    hz = 0.6;
  const points = roundedRect(hx, hz, r);
  const y = hz + r; // the bottom aisle's z
  const tag = (uid: string, position: P) => ({ uid, position });
  return {
    version: 1,
    name: "Warehouse",
    floor: { kind: "flat", size: [4, 3], color: "#d4d4d8", lines: [{ points, closed: true }] },
    walls: box(4, 3).map((w) => ({ ...w, height: 0.3, color: "#71717a" })),
    obstacles: [shelf(0, -0.25), shelf(0, 0.25)],
    tags: [
      tag(WAREHOUSE_TAGS.depot, [-0.9, y]),
      tag(WAREHOUSE_TAGS.A, [0.6, y]),
      tag(WAREHOUSE_TAGS.B, [hx + r, 0]),
      tag(WAREHOUSE_TAGS.C, [0, -y]),
    ],
    spawn: { position: [-1.1, y], heading: 0 },
    goals: [
      { id: "A", center: [0.6, y], radius: 0.12, color: "#2563eb" },
      { id: "B", center: [hx + r, 0], radius: 0.12, color: "#2563eb" },
      { id: "C", center: [0, -y], radius: 0.12, color: "#2563eb" },
    ],
  };
}
