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
  /** Draw a smooth curve through the points (a Catmull-Rom spline) instead of straight segments. */
  smooth: z.boolean().default(false),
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

/**
 * A flat sheet that tools mark (T15.17): paper on a plotter bed, a wooden workpiece under a CNC
 * cutter or laser, a printer's build plate. A fixed box whose top face is at height `top`; the
 * page paints pen ink, laser burns and cut grooves onto its texture.
 */
export const sheet = z.object({
  id,
  kind: z.enum(["paper", "wood", "plate"]).default("paper"),
  /** Centre of the sheet on the floor, [x, z]. */
  center: point2,
  /** Side lengths [x, z], m (A4 paper is 0.297 × 0.21). */
  size: z.tuple([positive.max(10), positive.max(10)]),
  /** Height of the top face above the floor, m. */
  top: finite.min(0).max(10).default(0.001),
  thickness: positive.max(1).default(0.001),
  color: color.default("#fbfaf5"),
  friction: finite.min(0).max(5).default(0.6),
});
export type Sheet = z.output<typeof sheet>;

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

/**
 * An RFID tag (a MIFARE Classic 1K sticker) lying on the floor, as warehouse AGVs use to know
 * where they are. A down-facing RC522 reader (sensor kind `rfid`) reads it while the reader is
 * within `radius` of the tag's centre and less than 5 cm above it.
 */
export const floorTag = z.object({
  /** 4-byte UID, as 8 hex digits ("DEADBEEF"). */
  uid: z.string().regex(/^[0-9a-fA-F]{8}$/),
  position: point2,
  /** Read radius, m: an RC522 reads a 25 mm sticker from about 3 cm. */
  radius: positive.max(0.2).default(0.03),
  color: color.default("#2563eb"),
});

/**
 * A wedge to drive up: it rises from 0 at its back edge to `height` at its front edge, `length`
 * long along its heading and `width` wide. `position` is the centre of its footprint.
 */
export const ramp = z.object({
  position: point2,
  heading: finite.default(0),
  length: positive.max(50),
  width: positive.max(50),
  height: positive.max(10),
  color: color.default("#a8a29e"),
  friction: finite.min(0).max(5).default(0.8),
});

/**
 * A gate to drive or fly through: two posts `width` apart and a bar on top, the opening from
 * `elevation` to `elevation + height` above the floor. Heading 0 is passed along ±x.
 */
export const gate = z.object({
  id,
  center: point2,
  heading: finite.default(0),
  width: positive.max(20).default(0.4),
  height: positive.max(20).default(0.3),
  elevation: finite.min(0).max(100).default(0),
  color: color.default("#f97316"),
});

/** One phase of a traffic light or sign: shown for `ms`, then the next one (looping). */
export const signalPhase = z.object({
  ms: z.number().int().positive().max(600_000),
  color,
  /** Text on a sign ("STOP", "30"); a traffic light ignores it. */
  label: z.string().max(12).default(""),
});

/**
 * A traffic light or a road sign on a post. Its `script` cycles through phases in simulated
 * time (red 5 s, green 4 s, yellow 1 s...), so a colour sensor or a camera sees it change.
 * A sign with one phase never changes.
 */
export const signal = z.object({
  id,
  kind: z.enum(["light", "sign"]),
  position: point2,
  heading: finite.default(0),
  /** Height of the lamp or sign face above the floor, m. */
  height: positive.max(10).default(0.25),
  script: z.array(signalPhase).min(1).max(16),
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

/**
 * A built-in opponent robot (W14 sumo): a two-wheeled box driven by the opponent model in
 * forces/opponent.ts. `ai` "hunter" turns toward the learner's robot and pushes, backing off
 * at the white edge of the `ring` goal zone; "passive" never drives (its motors brake, as a
 * switched-off robot's do). `power` is its motor duty, 0–1; it waits `startMs` before moving.
 */
export const opponent = z.object({
  id,
  position: point2,
  heading: finite.default(0),
  /** Mass, kg (mini sumo: 0.5 at most). */
  mass: positive.max(5).default(0.5),
  /** Body size [x, y, z], m: length, height, width. */
  size: z
    .tuple([positive.max(0.5), positive.max(0.5), positive.max(0.5)])
    .default([0.1, 0.04, 0.1]),
  color: color.default("#b91c1c"),
  ai: z.enum(["hunter", "passive"]).default("hunter"),
  power: finite.min(0).max(1).default(0.6),
  startMs: z.number().int().min(0).max(600_000).default(0),
  /** Goal zone (a circle) the hunter stays inside. */
  ring: id.optional(),
  /** Tyre friction on the floor. */
  friction: finite.min(0).max(2).default(0.9),
});
export type Opponent = z.output<typeof opponent>;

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
  ramps: z.array(ramp).max(64).default([]),
  gates: z.array(gate).max(64).default([]),
  signals: z.array(signal).max(64).default([]),
  sheets: z.array(sheet).max(16).default([]),
  tags: z.array(floorTag).max(256).default([]),
  opponents: z.array(opponent).max(4).default([]),
  /**
   * Where the robot starts: [x, z] on the floor, a heading (degrees about +y) and a pitch
   * (degrees nose up, applied after the heading: a wall climber starts with pitch 90, standing
   * on its tail with its underside against a wall in front of it). `elevation` lifts the robot's
   * lowest point that far above the floor (a boat put in at the waterline), default 0.
   */
  spawn: z
    .object({
      position: point2,
      heading: finite,
      pitch: finite.min(-90).max(90).default(0),
      elevation: finite.min(0).max(100).optional(),
      /** Forward speed at the start, m/s: a hand-launched or catapulted aircraft. */
      speed: finite.min(0).max(50).optional(),
      /** With `speed`: hold the robot still at the spawn pose until this step (ms), then throw it. */
      launchMs: z.number().int().min(0).max(60_000).optional(),
    })
    .default({ position: [0, 0], heading: 0, pitch: 0 }),
  /**
   * Places of the other robots when several share the sandbox (T15.27): robot 1 starts at
   * `fleet[0]`, robot 2 at `fleet[1]`… (robot 0 at `spawn`). Same shape as `spawn`.
   */
  fleet: z
    .array(
      z.object({
        position: point2,
        heading: finite,
        pitch: finite.min(-90).max(90).default(0),
        elevation: finite.min(0).max(100).optional(),
      }),
    )
    .max(14)
    .default([]),
  /**
   * Water (T15.23, T15.24): the surface height above the floor, its current (m/s along x and
   * z), over the whole floor or over `area` ([x, z] corners of a rectangle). Robots in it get
   * buoyancy, water drag, thruster, foil and fin forces (marine.ts).
   */
  water: z
    .object({
      level: coord,
      current: point2.default([0, 0]),
      area: z.tuple([point2, point2]).optional(),
    })
    .optional(),
  /**
   * Steady wind (m/s, world frame) plus seeded gusts with standard deviation `gust` m/s per
   * horizontal axis (forces/wind.ts). Sails feel it (marine.ts), and so do robots that fly
   * (rotor drag and body drag).
   */
  wind: z.object({ velocity: vec3, gust: finite.min(0).max(50).default(0) }).optional(),
  /**
   * Scripted motor failures for drone lessons: at `atMs` the rotor driven by input `rotor` (an
   * ESC id on the canvas, or the motor part's id) stops making thrust.
   */
  rotorFailures: z
    .array(z.object({ atMs: z.number().int().min(0).max(3_600_000), rotor: id }))
    .max(16)
    .default([]),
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
export type Ramp = z.output<typeof ramp>;
export type Gate = z.output<typeof gate>;
export type Signal = z.output<typeof signal>;
export type FloorTag = z.output<typeof floorTag>;

/** Points per spline span: smooth enough for a 19 mm tape at robot scale. */
const SPLINE_STEPS = 8;

/**
 * The polyline a line is drawn and sensed as: its points, or for a smooth line a uniform Catmull-Rom
 * spline through them, SPLINE_STEPS points per span. Closed lines repeat
 * their first point at the end.
 */
export function linePoints(
  line: Pick<FloorLine, "points" | "closed" | "smooth">,
): [number, number][] {
  const p = line.points;
  const closed = line.closed && p.length > 2;
  if (!line.smooth || p.length < 3) return closed ? [...p, p[0]!] : p;
  const n = p.length;
  const at = (i: number) => (closed ? p[((i % n) + n) % n]! : p[Math.max(0, Math.min(n - 1, i))]!);
  const out: [number, number][] = [];
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < SPLINE_STEPS; k++) {
      const t = k / SPLINE_STEPS,
        t2 = t * t,
        t3 = t2 * t;
      // Catmull-Rom basis with tension 0.5 (Foley et al., "Computer Graphics", 11.2.6).
      const f = (q: number, r: number, s: number, u: number) =>
        0.5 *
        (2 * r + (s - q) * t + (2 * q - 5 * r + 4 * s - u) * t2 + (3 * r - q - 3 * s + u) * t3);
      out.push([f(a[0], b[0], c[0], d[0]), f(a[1], b[1], c[1], d[1])]);
    }
  }
  out.push(closed ? p[0]! : p[n - 1]!);
  return out;
}

/** Polyline segments of a line, including the closing one. */
function segments(line: FloorLine): [number, number, number, number][] {
  const p = linePoints(line);
  const out: [number, number, number, number][] = [];
  for (let i = 1; i < p.length; i++) out.push([...p[i - 1]!, ...p[i]!]);
  return out;
}

function distToSegment(x: number, z: number, [ax, az, bx, bz]: number[]): number {
  const dx = bx! - ax!,
    dz = bz! - az!;
  const len2 = dx * dx + dz * dz;
  const t = len2 ? Math.min(1, Math.max(0, ((x - ax!) * dx + (z - az!) * dz) / len2)) : 0;
  return Math.hypot(x - (ax! + t * dx), z - (az! + t * dz));
}

/** Distance from a floor point to a polyline (Infinity for fewer than two points). */
export function distanceToPolyline(points: readonly [number, number][], x: number, z: number) {
  let best = points.length === 1 ? Math.hypot(x - points[0]![0], z - points[0]![1]) : Infinity;
  for (let i = 1; i < points.length; i++)
    best = Math.min(best, distToSegment(x, z, [...points[i - 1]!, ...points[i]!]));
  return best;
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

/** The phase a traffic light or sign shows `ms` into the run (its script loops). */
export function signalAt(signal: Signal, ms: number): z.output<typeof signalPhase> {
  const total = signal.script.reduce((s, p) => s + p.ms, 0);
  let t = ((ms % total) + total) % total;
  for (const p of signal.script) {
    if (t < p.ms) return p;
    t -= p.ms;
  }
  return signal.script.at(-1)!;
}

/**
 * The ramp's six corners in world coordinates: back-left, back-right on the floor, front-left,
 * front-right on the floor, then front-left and front-right at its full height.
 */
export function rampCorners(r: Ramp): [number, number, number][] {
  const h = (r.heading * Math.PI) / 180;
  // Forward is +x turned by the heading; `side` is the robot frame's +z (right) turned with it.
  const f = [Math.cos(h), -Math.sin(h)],
    l = [Math.sin(h), Math.cos(h)];
  const pt = (along: number, side: number, y: number): [number, number, number] => [
    r.position[0] + f[0]! * along + l[0]! * side,
    y,
    r.position[1] + f[1]! * along + l[1]! * side,
  ];
  const a = r.length / 2,
    s = r.width / 2;
  return [
    pt(-a, -s, 0),
    pt(-a, s, 0),
    pt(a, -s, 0),
    pt(a, s, 0),
    pt(a, -s, r.height),
    pt(a, s, r.height),
  ];
}
