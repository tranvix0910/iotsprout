import type { WorldSpecInput } from "../worldSpec";

/*
 * Sandboxes of the advanced robots (T15.27–T15.29): several cars on one road (A13), a
 * crossroads two cars share (A13), a field for three drones (D13), a furnished room to map
 * with a lidar (A8) and a lane loop for camera driving (A9, A12). Frames as in worldSpec.ts.
 *
 * Known limits: walls and furniture are boxes; the lane loop's paint is matt (no glare for the
 * camera); nothing in these sandboxes moves except the robots.
 */

const ASPHALT = "#3a3d42";
const WHITE = "#f5f5f5";

/**
 * A13: a straight 8 m road with three cars in a row, 30 cm apart (centre to centre, about 9 cm
 * between bumpers), all facing +x. Robot 0 at the front.
 */
export function platoonRoad(): WorldSpecInput {
  return {
    version: 1,
    name: "Platoon road",
    floor: {
      kind: "flat",
      size: [10, 2],
      color: ASPHALT,
      friction: 0.9,
      lines: [
        {
          points: [
            [-4.5, -0.3],
            [4.5, -0.3],
          ],
          width: 0.02,
          color: WHITE,
        },
        {
          points: [
            [-4.5, 0.3],
            [4.5, 0.3],
          ],
          width: 0.02,
          color: WHITE,
        },
      ],
    },
    spawn: { position: [-2.4, 0], heading: 0 },
    fleet: [
      { position: [-2.7, 0], heading: 0 },
      { position: [-3.0, 0], heading: 0 },
    ],
  };
}

/** Where the crossroads' two roads meet, and how far from it each car starts. */
export const CROSSROADS = { start: 1.2, box: 0.3 } as const;

/**
 * A13: two roads crossing at the origin. Car 0 comes from the west heading east, car 1 from
 * the south heading north, both 1.2 m from the middle, so driving blind they meet in the box.
 * Goal zones past the crossing on each road.
 */
export function crossroads(): WorldSpecInput {
  const s = CROSSROADS.start;
  return {
    version: 1,
    name: "Crossroads",
    floor: {
      kind: "flat",
      size: [4, 4],
      color: "#d6d3d1",
      friction: 0.9,
      lines: [
        // The box both cars must not be in at once.
        {
          points: [
            [-0.3, -0.3],
            [0.3, -0.3],
            [0.3, 0.3],
            [-0.3, 0.3],
          ],
          closed: true,
          width: 0.02,
          color: "#eab308",
        },
      ],
    },
    spawn: { position: [-s, 0], heading: 0 },
    // Heading 90 is counter-clockwise from +x seen from above: toward −z (north).
    fleet: [{ position: [0, s], heading: 90 }],
    goals: [
      { id: "east", center: [1.3, 0], radius: 0.2 },
      { id: "north", center: [0, -1.3], radius: 0.2 },
    ],
  };
}

/** D13: a grass field for three quadcopters lined up 1.5 m apart along z. */
export function swarmField(): WorldSpecInput {
  return {
    version: 1,
    name: "Swarm field",
    floor: { kind: "flat", size: [30, 30], color: "#4d7c0f", friction: 0.9 },
    spawn: { position: [0, 0], heading: 0 },
    fleet: [
      { position: [0, 1.5], heading: 0 },
      { position: [0, -1.5], heading: 0 },
    ],
    geoOrigin: { lat: 48.8584, lon: 2.2945, alt: 35 },
  };
}

/** The lidar room's walls and furniture, also the grader's ground truth for maps. */
export const LIDAR_ROOM = {
  /** Half sizes of the room, m: 4 × 3 m inside. */
  half: [2, 1.5] as [number, number],
  /** Boxes on the floor: centre [x, z] and size [x, z], m. */
  boxes: [
    { at: [0.6, -0.6], size: [0.8, 0.5] },
    { at: [-0.9, 0.7], size: [0.5, 0.9] },
    { at: [1.3, 0.8], size: [0.4, 0.4] },
  ] as { at: [number, number]; size: [number, number] }[],
  /** A wall across the room from the north wall, leaving a 0.8 m doorway at the south. */
  divider: { x: -0.2, from: -1.5, to: 0.1 },
};

/**
 * A8: a 4 × 3 m room with three pieces of furniture and a half wall. The robot starts in the
 * south-west corner facing east; the goal is in the north-east corner, behind the furniture.
 */
export function lidarRoom(): WorldSpecInput {
  const [hx, hz] = LIDAR_ROOM.half;
  const h = 0.25;
  const wall = (from: [number, number], to: [number, number]) => ({
    from,
    to,
    height: h,
    thickness: 0.04,
    color: "#d6c7a1",
  });
  const d = LIDAR_ROOM.divider;
  return {
    version: 1,
    name: "Room to map",
    floor: { kind: "flat", size: [5, 4], color: "#e7e5e4", friction: 0.8 },
    walls: [
      wall([-hx, -hz], [hx, -hz]),
      wall([hx, -hz], [hx, hz]),
      wall([hx, hz], [-hx, hz]),
      wall([-hx, hz], [-hx, -hz]),
      wall([d.x, d.from], [d.x, d.to]),
    ],
    obstacles: LIDAR_ROOM.boxes.map((b) => ({
      shape: "box" as const,
      size: [b.size[0], 0.3, b.size[1]] as [number, number, number],
      position: [b.at[0], 0.15, b.at[1]] as [number, number, number],
      color: "#8b5e3c",
    })),
    spawn: { position: [-1.6, 1.1], heading: 0 },
    goals: [{ id: "goal", center: [1.55, -1.05], radius: 0.18 }],
  };
}

/** The lane loop's centre line: a 3 × 2 m rounded rectangle, also the grader's path. */
export function laneLoopCentre(): [number, number][] {
  const pts: [number, number][] = [];
  const [hx, hz, r] = [1.0, 0.5, 0.5];
  const corners: [number, number, number][] = [
    [hx, hz, 0],
    [hx, -hz, -90],
    [-hx, -hz, -180],
    [-hx, hz, -270],
  ];
  for (const [cx, cz, a0] of corners)
    for (let i = 0; i <= 8; i++) {
      const a = ((a0 - (90 * i) / 8) * Math.PI) / 180;
      pts.push([cx + r * Math.cos(a + Math.PI / 2), cz + r * Math.sin(a + Math.PI / 2)]);
    }
  return pts;
}

/**
 * A9, A12: a closed lane on dark asphalt with two white edge lines 30 cm apart (one either
 * side of the centre line) for a camera car. The car starts on the bottom straight heading +x
 * (counter-clockwise round the loop seen from above is to the left).
 */
export function laneLoop(): WorldSpecInput {
  const c = laneLoopCentre();
  const offset = (d: number): [number, number][] =>
    c.map(([x, z], i) => {
      const [px, pz] = c[(i + c.length - 1) % c.length]!;
      const [nx, nz] = c[(i + 1) % c.length]!;
      const tx = nx - px,
        tz = nz - pz;
      const n = Math.hypot(tx, tz) || 1;
      // Left of the direction of travel is (tz, −tx)/n.
      return [x + (d * tz) / n, z - (d * tx) / n];
    });
  return {
    version: 1,
    name: "Lane loop",
    floor: {
      kind: "flat",
      size: [4, 3],
      color: ASPHALT,
      friction: 0.9,
      lines: [
        { points: offset(0.15), closed: true, width: 0.025, color: WHITE },
        { points: offset(-0.15), closed: true, width: 0.025, color: WHITE },
      ],
    },
    spawn: { position: c[0]!, heading: 0 },
  };
}
