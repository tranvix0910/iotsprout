import type { WorldSpecInput } from "../worldSpec";

/*
 * Sandboxes for car-like robots (plan W3, W4, W11, A10, A11). Units are metres at the 1/16
 * scale of the W3 car (180 mm wheelbase): a 30 cm lane is about 5 m on a real road.
 */

const ASPHALT = "#3a3d42";
const CURB = "#9ca3af";
const WHITE = "#f5f5f5";

/** A closed rounded rectangle centred on the origin: straights of `lx` × `lz`, corners of `r`. */
function roundedRect(lx: number, lz: number, r: number, n = 8): [number, number][] {
  const hx = lx / 2,
    hz = lz / 2;
  const pts: [number, number][] = [];
  // Corners counter-clockwise from the bottom right (+x, +z), seen from above with z down.
  const corners: [number, number, number][] = [
    [hx, hz, 0],
    [hx, -hz, -90],
    [-hx, -hz, -180],
    [-hx, hz, -270],
  ];
  for (const [cx, cz, a0] of corners)
    for (let i = 0; i <= n; i++) {
      const a = ((a0 + (-90 * i) / n) * Math.PI) / 180;
      pts.push([cx + r * Math.cos(a + Math.PI / 2), cz + r * Math.sin(a + Math.PI / 2)]);
    }
  return pts;
}

/**
 * The lane loop of the street (W3, A10): a 3.2 × 2 m block with 0.5 m corners. The white
 * centre line of the driving lane is the first floor line, so `pathError` grades against it
 * and a line sensor can follow it. Two crossing streets cut the long sides (the
 * intersections), each with a traffic light on a 10 s cycle (red 4 s, green 5 s, yellow 1 s)
 * facing the car as it comes up to the stop line, and a stop line drawn across the lane.
 */
export function laneLoopPath(): [number, number][] {
  return roundedRect(2.2, 1.0, 0.5);
}

export function street(): WorldSpecInput {
  const lane = laneLoopPath();
  // The two stop lines: 25 cm before each crossing street, across the lane.
  const stop = (
    x: number,
    z: number,
  ): { points: [number, number][]; width: number; color: string } => ({
    points: [
      [x, z - 0.12],
      [x, z + 0.12],
    ],
    width: 0.03,
    color: WHITE,
  });
  return {
    version: 1,
    name: "Street with intersections",
    floor: {
      kind: "flat",
      size: [5, 4],
      color: "#6b8e5a", // grass around the block
      friction: 0.9,
      lines: [
        // The lane centre line first: pathError and the lesson's line sensor use it.
        { points: lane, closed: true, width: 0.025, color: WHITE },
        // The road: a wide dark band under the lane (drawn as a thick line).
        { points: lane, closed: true, width: 0.5, color: ASPHALT },
        // The crossing streets.
        {
          points: [
            [0.6, -1.6],
            [0.6, 1.6],
          ],
          width: 0.5,
          color: ASPHALT,
        },
        {
          points: [
            [-0.6, -1.6],
            [-0.6, 1.6],
          ],
          width: 0.5,
          color: ASPHALT,
        },
        stop(0.25, 1.0),
        stop(-0.25, -1.0),
      ],
    },
    // Lights stand at the right edge of the lane, 3 cm before the stop line, with the lamp
    // 12 cm up: the car drives +x along the bottom side (z = +1) and −x along the top, so its
    // right is +z on the bottom side and −z on the top. A colour sensor on the car's right
    // side, 8 cm out, passes 2.5 cm from the lamp face (its range is 5 cm); the wheels clear
    // the post by 1.4 cm.
    signals: [
      {
        id: "light-south",
        kind: "light",
        position: [0.28, 1.125],
        heading: 180,
        height: 0.12,
        script: [
          { ms: 4000, color: "#e53935", label: "red" },
          { ms: 5000, color: "#43a047", label: "green" },
          { ms: 1000, color: "#fdd835", label: "yellow" },
        ],
      },
      {
        id: "light-north",
        kind: "light",
        position: [-0.28, -1.125],
        heading: 0,
        height: 0.12,
        script: [
          { ms: 5000, color: "#43a047", label: "green" },
          { ms: 1000, color: "#fdd835", label: "yellow" },
          { ms: 4000, color: "#e53935", label: "red" },
        ],
      },
      {
        id: "stop-sign",
        kind: "sign",
        position: [1.8, 0.0],
        heading: 90,
        height: 0.12,
        script: [{ ms: 1000, color: "#c62828", label: "STOP" }],
      },
    ],
    // Houses on the block and outside it: walls the car must not touch.
    obstacles: [
      { shape: "box", size: [1.2, 0.2, 0.3], position: [0, 0.1, 0], color: "#b45309" },
      { shape: "box", size: [0.5, 0.25, 0.4], position: [1.7, 0.125, -1.6], color: "#78716c" },
      { shape: "box", size: [0.5, 0.25, 0.4], position: [-1.7, 0.125, 1.6], color: "#78716c" },
    ],
    goals: [
      { id: "south-crossing", center: [0.6, 1.0], halfSize: [0.25, 0.25] },
      { id: "before-south-light", center: [0.12, 1.0], halfSize: [0.13, 0.2] },
      { id: "finish", center: [-1.6, 0], halfSize: [0.25, 0.3] },
    ],
    // The car starts on the bottom side of the block heading +x (counter-clockwise loop).
    spawn: { position: [-0.7, 1.0], heading: 0 },
  };
}

/**
 * A parking lot (A11): a 3 × 2 m lot with a curb along the bottom edge, two parked cars
 * (W3-sized boxes) with a 0.65 m gap between them for parallel parking, and a row of three
 * perpendicular bays at the top, the middle one free. The car starts beside the parked cars,
 * driving +x, 35 cm out from the parked cars' centre line.
 *
 * Gap: the W3 car is 0.26 m long but turns on a 0.31 m radius at 30° lock (a real car manages
 * ~1.3 car lengths with a 5 m radius); with this car's tighter-than-scale lock the two-arc
 * manoeuvre needs 0.65 m, 2.5 car lengths.
 */
export const PARKING = {
  /** z of the curb line (the kerb face). */
  curbZ: 0.7,
  /** The free parallel space between the parked cars: [x0, x1]. */
  gap: [-0.25, 0.4] as [number, number],
  /** The free perpendicular bay: centre [x, z] and half sizes. */
  bay: { center: [0.6, -0.6] as [number, number], halfSize: [0.14, 0.2] as [number, number] },
} as const;

export function parkingLot(): WorldSpecInput {
  const { curbZ, gap, bay } = PARKING;
  const parked = (x: number, z: number, heading = 0) => ({
    shape: "box" as const,
    size: [0.26, 0.08, 0.17] as [number, number, number],
    position: [x, 0.04, z] as [number, number, number],
    heading,
    color: "#1e88e5",
  });
  const carZ = curbZ - 0.11;
  return {
    version: 1,
    name: "Parking lot",
    floor: {
      kind: "flat",
      size: [3.2, 2.2],
      color: ASPHALT,
      friction: 0.9,
      lines: [
        // The parallel space, marked on the floor.
        {
          points: [
            [gap[0], curbZ],
            [gap[0], curbZ - 0.2],
            [gap[1], curbZ - 0.2],
            [gap[1], curbZ],
          ],
          width: 0.012,
          color: WHITE,
        },
        // Bay separators of the perpendicular row.
        ...[0.3, 0.9, 1.2, 0.0].map((x) => ({
          points: [
            [x + 0.15, -0.8],
            [x + 0.15, -0.38],
          ] as [number, number][],
          width: 0.012,
          color: WHITE,
        })),
      ],
    },
    walls: [
      // The curb: a low wall the sonar sees and the car must not touch.
      {
        from: [-1.5, curbZ + 0.01],
        to: [1.5, curbZ + 0.01],
        height: 0.03,
        thickness: 0.02,
        color: CURB,
      },
      // The lot's back wall behind the bays.
      { from: [-1.5, -0.85], to: [1.5, -0.85], height: 0.1, thickness: 0.02, color: CURB },
    ],
    obstacles: [
      parked(gap[0] - 0.17, carZ),
      parked(gap[1] + 0.17, carZ),
      parked(gap[1] + 0.47, carZ),
      // Cars in the bays left and right of the free one.
      parked(bay.center[0] - 0.3, bay.center[1], 90),
      parked(bay.center[0] + 0.3, bay.center[1], 90),
    ],
    goals: [
      {
        id: "parallel-space",
        center: [(gap[0] + gap[1]) / 2, carZ],
        halfSize: [(gap[1] - gap[0]) / 2 - 0.08, 0.06],
      },
      { id: "bay", center: bay.center, halfSize: bay.halfSize },
    ],
    // 35 cm out from the parked cars' centre line: about 7 cm between the two cars' sides.
    spawn: { position: [-1.0, carZ - 0.24], heading: 0 },
  };
}

/**
 * The race track (W4): a 12 × 6 m loop for the 1/10 race car, with
 * two straights, two hairpins and a kink; 1 m of asphalt down the middle. The centre line is the first floor line (for
 * `pathError` and lap timing); a start/finish zone sits on the bottom straight.
 */
export function raceTrackCentre(): [number, number][] {
  return [
    [-4, 3],
    [0, 3],
    [4, 3],
    [5.6, 2.2],
    [6, 0],
    [5.6, -2.2],
    [4, -3],
    [1.5, -3],
    [0, -1.8],
    [-1.5, -3],
    [-4, -3],
    [-5.6, -2.2],
    [-6, 0],
    [-5.6, 2.2],
  ];
}

export function raceTrack(): WorldSpecInput {
  const centre = raceTrackCentre();
  return {
    version: 1,
    name: "Race track",
    floor: {
      kind: "flat",
      size: [15, 9],
      color: "#5b7d4a",
      friction: 0.8,
      lines: [
        { points: centre, closed: true, smooth: true, width: 0.05, color: WHITE },
        // The asphalt: a 1 m band (lines are capped at 1 m wide).
        { points: centre, closed: true, smooth: true, width: 1, color: ASPHALT },
      ],
    },
    goals: [{ id: "start", center: [-2, 3], halfSize: [0.3, 0.7] }],
    spawn: { position: [-3, 3], heading: 0 },
  };
}
