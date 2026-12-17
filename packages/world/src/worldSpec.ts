import { z } from "zod";

/*
 * A sandbox: the floor, what stands on it and what moves in it. Validated with zod on load,
 * since saved projects and lesson files are untrusted input to the worker. Counts are capped so
 * one project cannot build a world that stalls the simulation.
 *
 * Frames: y is up, the floor is the plane y = 0, and 2D points on the floor are [x, z] in metres.
 * Headings are degrees of rotation about +y (counter-clockwise seen from above); heading 0 faces +x.
 */

const finite = z.number().finite();
const positive = finite.positive();
/** Anywhere in a 1 km square around the origin. */
const coord = finite.min(-500).max(500);
const point2 = z.tuple([coord, coord]);
const vec3 = z.tuple([coord, coord, coord]);
const size3 = z.tuple([positive.max(100), positive.max(100), positive.max(100)]);
const id = z.string().min(1).max(64);
const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .default("#888888");

/** A painted line on the floor (the track a line follower reads), drawn as a polyline. */
export const floorLine = z.object({
  points: z.array(point2).min(2).max(2000),
  /** Line width, m (electrical tape is 0.019). */
  width: positive.max(1).default(0.019),
  color: color.default("#111111"),
  /** Join the last point back to the first. */
  closed: z.boolean().default(false),
});

export const floor = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("flat"),
    /** Full side lengths [x, z] of the floor, m. */
    size: z.tuple([positive.max(1000), positive.max(1000)]).default([10, 10]),
    friction: finite.min(0).max(5).default(0.8),
    color: color.default("#f2f2f2"),
    lines: z.array(floorLine).max(64).default([]),
  }),
  /**
   * Placeholder for rough terrain (T15.20): heights on a grid of rows × cols points spread over
   * `size`. Built as a Rapier heightfield.
   */
  z
    .object({
      kind: z.literal("heightfield"),
      size: z.tuple([positive.max(1000), positive.max(1000)]),
      rows: z.number().int().min(2).max(256),
      cols: z.number().int().min(2).max(256),
      /** rows × cols heights in metres, row-major. */
      heights: z.array(finite.min(-100).max(100)).max(65536),
      friction: finite.min(0).max(5).default(0.8),
      color: color.default("#b5a27a"),
      lines: z.array(floorLine).max(64).default([]),
    })
    .refine((f) => f.heights.length === f.rows * f.cols, {
      message: "heights must have rows × cols values",
      path: ["heights"],
    }),
]);

/** A straight wall standing on the floor from one point to another. */
export const wall = z.object({
  from: point2,
  to: point2,
  height: positive.max(10).default(0.1),
  thickness: positive.max(5).default(0.012),
  color: color.default("#c8b48c"),
});

const shape = z.discriminatedUnion("shape", [
  z.object({ shape: z.literal("box"), size: size3 }),
  z.object({ shape: z.literal("cylinder"), radius: positive.max(50), height: positive.max(100) }),
  z.object({ shape: z.literal("sphere"), radius: positive.max(50) }),
]);

const placed = {
  id: id.optional(),
  /** Centre of the object. */
  position: vec3,
  heading: finite.default(0),
  color: color,
  friction: finite.min(0).max(5).default(0.6),
};

/** A fixed obstacle. */
export const obstacle = z.intersection(shape, z.object(placed));
/** An object that can be pushed or picked up. */
export const movable = z.intersection(shape, z.object({ ...placed, mass: positive.max(1000) }));

/** An area on the floor the grader checks (reach this zone, put the cube here). */
export const goalZone = z.object({
  id,
  center: point2,
  /** Circle radius, or the [x, z] half sizes of a rectangle. */
  radius: positive.max(500).optional(),
  halfSize: z.tuple([positive.max(500), positive.max(500)]).optional(),
  color: color.default("#2e9e4f"),
});

/** An object moving along a path at a constant speed (a person to follow, a car to avoid). */
export const scripted = z.intersection(
  shape,
  z.object({
    id,
    /** Path of the object's centre on the floor; its height is `y`. */
    path: z.array(point2).min(2).max(500),
    y: coord.default(0.05),
    speed: positive.max(50),
    loop: z.boolean().default(true),
    color: color,
  }),
);

export const worldSpec = z.object({
  version: z.literal(1),
  name: z.string().max(100).default("Sandbox"),
  gravity: finite.min(0).max(50).default(9.81),
  floor: floor.default({
    kind: "flat",
    size: [10, 10],
    friction: 0.8,
    color: "#f2f2f2",
    lines: [],
  }),
  walls: z.array(wall).max(1024).default([]),
  obstacles: z.array(obstacle).max(512).default([]),
  movables: z.array(movable).max(256).default([]),
  goals: z.array(goalZone).max(64).default([]),
  scripted: z.array(scripted).max(32).default([]),
  /** Where the robot starts: [x, z] on the floor and a heading. */
  spawn: z.object({ position: point2, heading: finite }).default({ position: [0, 0], heading: 0 }),
  /** Placeholder for boats (T15.23): the water surface height and its current. */
  water: z.object({ level: coord, current: point2.default([0, 0]) }).optional(),
  /** Placeholder for drones and sailing (T15.21, T15.23): steady wind plus gusts. */
  wind: z.object({ velocity: vec3, gust: finite.min(0).max(50).default(0) }).optional(),
  /** Geographic position of the origin, for GPS (T15.20): +x is east, -z is north. */
  geoOrigin: z
    .object({
      lat: finite.min(-90).max(90),
      lon: finite.min(-180).max(180),
      alt: finite.min(-500).max(9000).default(0),
    })
    .optional(),
});
export type WorldSpec = z.output<typeof worldSpec>;
export type WorldSpecInput = z.input<typeof worldSpec>;
export type FloorLine = z.output<typeof floorLine>;
export type GoalZone = z.output<typeof goalZone>;

/** Polyline segments of a line, including the closing one. */
function segments(line: FloorLine): [number, number, number, number][] {
  const p = line.points;
  const out: [number, number, number, number][] = [];
  for (let i = 1; i < p.length; i++) out.push([...p[i - 1]!, ...p[i]!]);
  if (line.closed && p.length > 2) out.push([...p.at(-1)!, ...p[0]!]);
  return out;
}

function distToSegment(x: number, z: number, [ax, az, bx, bz]: number[]): number {
  const dx = bx! - ax!,
    dz = bz! - az!;
  const len2 = dx * dx + dz * dz;
  const t = len2 ? Math.min(1, Math.max(0, ((x - ax!) * dx + (z - az!) * dz) / len2)) : 0;
  return Math.hypot(x - (ax! + t * dx), z - (az! + t * dz));
}

/** Distance from a floor point to the nearest painted line (Infinity without lines). */
export function distanceToLine(spec: WorldSpec, x: number, z: number): number {
  let best = Infinity;
  for (const line of spec.floor.lines)
    for (const s of segments(line)) best = Math.min(best, distToSegment(x, z, s) - line.width / 2);
  return Math.max(0, best);
}

/** The colour of the floor at a point: a line's colour if one covers it, else the floor's. */
export function floorColorAt(spec: WorldSpec, x: number, z: number): string {
  for (const line of spec.floor.lines)
    for (const s of segments(line)) if (distToSegment(x, z, s) <= line.width / 2) return line.color;
  return spec.floor.color;
}

/** Whether a floor point is inside a goal zone. */
export function inGoal(goal: GoalZone, x: number, z: number): boolean {
  const dx = x - goal.center[0],
    dz = z - goal.center[1];
  if (goal.halfSize) return Math.abs(dx) <= goal.halfSize[0] && Math.abs(dz) <= goal.halfSize[1];
  return Math.hypot(dx, dz) <= (goal.radius ?? 0);
}
