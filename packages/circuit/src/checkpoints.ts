/**
 * Checkpoint rules: what a lesson checks in the learner's running project. Lessons list them in
 * frontmatter; the grader (`@iotsprout/grader`) runs the project headless and evaluates them.
 *
 * ```yaml
 * checkpoints:
 *   runMs: 2000
 *   inputs:
 *     - { atMs: 500, part: btn, props: { pressed: true } }
 *   rules:
 *     - { type: pinToggles, pin: D13, minTimes: 4, withinMs: 1000 }
 *     - { type: partConnected, part: led1, pin: A, toNet: "uno:13" }
 *     - type: sequence
 *       steps:
 *         - { parts: { led1: { lit: true } }, minMs: 50, maxMs: 3000 }
 *         - { parts: { led1: { lit: false } }, minMs: 50, maxMs: 3000 }
 * ```
 *
 * `pinPeriod` and `sequence` accept a range of timings, so a correct sketch with other delay()
 * values passes too. Prefer them to the fixed-time rules whenever the lesson allows a choice.
 */
import { z } from "zod";
import { unoSimPin } from "./parts";

/** Longest simulated run a lesson may ask for, to keep grading fast. */
export const MAX_RUN_MS = 60_000;

const SIM_PINS = [
  ...Array.from({ length: 14 }, (_, i) => `D${i}` as const),
  ...Array.from({ length: 6 }, (_, i) => `A${i}` as const),
];
/** Uno pin as the simulator names it; the same set as sim-core's ArduinoPin. */
export type CheckpointPin =
  `D${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13}` | `A${0 | 1 | 2 | 3 | 4 | 5}`;

/** "D13", "13" or "A0" → the simulator's pin name ("D13", "A0"), or undefined. */
function simPin(s: string): CheckpointPin | undefined {
  const sim = unoSimPin(/^D\d+$/.test(s) ? s.slice(1) : s);
  return sim && SIM_PINS.includes(sim) ? (sim as CheckpointPin) : undefined;
}
const unknownPin = (s: string) => `Unknown board pin "${s}" (use D0–D13 or A0–A5)`;

const BoardPin = z.string().transform((s, ctx): CheckpointPin => {
  const sim = simPin(s);
  if (sim) return sim;
  ctx.addIssue({ code: "custom", message: unknownPin(s) });
  return z.NEVER;
});

const Ms = z.number().finite().nonnegative().max(MAX_RUN_MS);
const PositiveMs = z.number().finite().positive().max(MAX_RUN_MS);

/** Optional text shown in the checklist instead of the generated description. */
const base = { label: z.string().min(1).optional() };

/**
 * What an output pin does: "toggling" when it changed at least twice in the last
 * `TOGGLE_WINDOW_MS` (PWM, tone()), else its steady level. analogWrite(pin, 255) is "high";
 * any duty between 0 and 255 is "toggling". A pin that is not an output counts as "low".
 */
export const PinActivity = z.enum(["high", "low", "toggling"]);
export type PinActivity = z.infer<typeof PinActivity>;
export const TOGGLE_WINDOW_MS = 10;

const PartWant = z
  .object({ lit: z.boolean().optional(), active: z.boolean().optional() })
  .refine((w) => w.lit !== undefined || w.active !== undefined, {
    message: "needs lit or active",
  });

/** One state of a `sequence`: parts and pins that must all hold, and how long it may last. */
export const SequenceStep = z
  .object({
    /** Short name for reasons, e.g. "yellow only". Generated from the conditions if missing. */
    name: z.string().min(1).optional(),
    parts: z.record(z.string().min(1), PartWant).optional(),
    pins: z
      .record(z.string(), PinActivity)
      .transform((pins, ctx) => {
        const out: Partial<Record<CheckpointPin, PinActivity>> = {};
        for (const [name, want] of Object.entries(pins)) {
          const pin = simPin(name);
          if (pin) out[pin] = want;
          else ctx.addIssue({ code: "custom", message: unknownPin(name) });
        }
        return out;
      })
      .optional(),
    minMs: Ms.optional(),
    maxMs: PositiveMs.optional(),
  })
  .refine((s) => Object.keys(s.parts ?? {}).length + Object.keys(s.pins ?? {}).length > 0, {
    message: "a sequence step needs parts or pins",
  })
  .refine((s) => s.minMs === undefined || s.maxMs === undefined || s.minMs <= s.maxMs, {
    message: "minMs must not be more than maxMs",
  });
export type SequenceStep = z.infer<typeof SequenceStep>;

const Coord = z.number().finite().min(-500).max(500);
const Point2 = z.tuple([Coord, Coord]);
const Id = z.string().min(1).max(64);
const NonNegative = z.number().finite().nonnegative();

/**
 * Rules about the robot in its 3D sandbox (T15.12). The grader runs the sketch, the device
 * models and the physics world in lockstep and checks the robot's chassis (its root body)
 * unless a rule says otherwise. Positions are [x, z] on the floor in metres, heights are y.
 * Every rule has `fromMs` where it makes sense, so the start of a run can be ignored.
 */
export const WORLD_RULES = [
  "reachZone",
  "noCollision",
  "followLine",
  "withinTime",
  "pathError",
  "holdAltitude",
  "maxTilt",
  "holdHeading",
  "hover",
  "passGates",
  "servoAngle",
  "objectInZone",
  "drawingMatches",
  "stayAfloat",
  "depthHold",
  "batteryLeft",
  "coverage",
  "stopAt",
  "followDistance",
  "visitZones",
  "wheelsOnGround",
  "platoon",
  "formation",
  "robotsApart",
  "pushOut",
  "stayInZone",
  "lapTime",
] as const;
export type WorldRuleType = (typeof WORLD_RULES)[number];

/**
 * Several-robot sandboxes (T15.27): which robot a rule is about, 0 (the first, default) to 14.
 * Robot n starts at the sandbox's `fleet[n - 1]` place.
 */
const robot = { robot: z.number().int().min(0).max(14).default(0) };

const worldRules = [
  /** The robot gets into goal zone `zone`; with `stay`, it is still there when the run ends. */
  z.object({
    ...base,
    ...robot,
    type: z.literal("reachZone"),
    zone: Id,
    stay: z.boolean().default(false),
  }),
  /**
   * The robot never touches a wall, obstacle, gate, sign or moving object after `fromMs`.
   * Ramps and the floor are ground, not collisions; pushed objects count only with
   * `movables: true`.
   */
  z.object({
    ...base,
    type: z.literal("noCollision"),
    fromMs: Ms.optional(),
    movables: z.boolean().default(false),
  }),
  /**
   * A point on the robot (`point`, [x, z] in the robot frame, default its centre) stays within
   * `tolerance` m of a painted floor line for at least `minShare` of the run after `fromMs`,
   * and the robot travels at least `minDistance` m.
   */
  z.object({
    ...base,
    type: z.literal("followLine"),
    point: Point2.default([0, 0]),
    tolerance: z.number().finite().positive().max(1).default(0.03),
    minShare: z.number().finite().min(0).max(1).default(0.8),
    minDistance: NonNegative.max(1000).default(0.3),
    fromMs: Ms.optional(),
  }),
  /** The robot first reaches goal zone `zone` between `minMs` (default 0) and `maxMs`. */
  z
    .object({
      ...base,
      type: z.literal("withinTime"),
      zone: Id,
      maxMs: PositiveMs,
      minMs: Ms.default(0),
    })
    .refine((r) => r.minMs <= r.maxMs, { message: "minMs must not be more than maxMs" }),
  /**
   * The robot's path after `fromMs` stays close to a reference path: a polyline `path`, or the
   * sandbox's first floor line. Mean distance at most `maxMean`, worst at most `maxError` if
   * given, and it must travel at least `minDistance` m.
   */
  z.object({
    ...base,
    type: z.literal("pathError"),
    path: z.array(Point2).min(2).max(2000).optional(),
    maxMean: z.number().finite().positive().max(100),
    maxError: z.number().finite().positive().max(100).optional(),
    minDistance: NonNegative.max(1000).default(0.3),
    fromMs: Ms.optional(),
  }),
  /** Height (y) stays within `tolerance` of `altitude` from `fromMs` to `toMs` (or the end). */
  z.object({
    ...base,
    type: z.literal("holdAltitude"),
    altitude: Coord,
    tolerance: z.number().finite().positive().max(100).default(0.1),
    fromMs: Ms.default(0),
    toMs: PositiveMs.optional(),
  }),
  /**
   * Pitch and roll stay within ±`maxDeg` after `fromMs`: of the chassis, or of robot body
   * `body` (a balanced pendulum rod, a ball-on-plate's plate) measured from upright.
   */
  z.object({
    ...base,
    type: z.literal("maxTilt"),
    maxDeg: z.number().finite().positive().max(180),
    fromMs: Ms.optional(),
    body: Id.optional(),
  }),
  /**
   * The robot's heading (degrees, 0 along +x, positive turning left seen from above) stays within
   * `tolerance` of `heading` from `fromMs` to `toMs` (or the end). A drone that yaws on command.
   */
  z.object({
    ...base,
    type: z.literal("holdHeading"),
    heading: z.number().finite().min(-180).max(180),
    tolerance: z.number().finite().positive().max(180).default(10),
    fromMs: Ms.default(0),
    toMs: PositiveMs.optional(),
  }),
  /**
   * From `fromMs` to the end (at least `minMs` of it), the robot stays within `radius` m of
   * `position` (default the spawn point) and within `tolerance` of `altitude`.
   */
  z.object({
    ...base,
    type: z.literal("hover"),
    position: Point2.optional(),
    altitude: Coord,
    radius: z.number().finite().positive().max(100).default(0.2),
    tolerance: z.number().finite().positive().max(100).default(0.1),
    fromMs: Ms.default(0),
  }),
  /** The robot passes through every gate in `gates` (by id), in that order unless `ordered: false`. */
  z.object({
    ...base,
    type: z.literal("passGates"),
    gates: z.array(Id).min(1).max(64),
    ordered: z.boolean().default(true),
  }),
  /**
   * The servo (or any revolute joint) `joint` is at `angle` degrees ± `tolerance` at `afterMs`
   * (default the end of the run). A servo joint reads in servo degrees (90 is centred on a
   * 180° servo); other joints read their angle from the rest pose.
   */
  z.object({
    ...base,
    type: z.literal("servoAngle"),
    joint: Id,
    angle: z.number().finite().min(-3600).max(3600),
    tolerance: z.number().finite().positive().max(180).default(5),
    afterMs: Ms.optional(),
  }),
  /** Movable object `object` is in goal zone `zone` at the end (or at any time with `atEnd: false`). */
  z.object({
    ...base,
    type: z.literal("objectInZone"),
    object: Id,
    zone: Id,
    atEnd: z.boolean().default(true),
  }),
  /**
   * What the robot draws matches a target shape: while the pen is down, a point on the robot
   * (`point`, [x, z] in the robot frame) traces a path. At least `minPrecision` of the trace
   * must lie within `tolerance` of the target polyline, and the trace must come within
   * `tolerance` of at least `minCoverage` of the target. The pen is always down, or down while
   * input `pen.input` (a servo pulse, a motor duty) is above or below `pen.threshold`.
   * With `tool` (a robot tool's part id: a plotter pen, a laser, a cutter, a nozzle) the trace
   * is that tool's marks instead, in world [x, z], so `target` is in world coordinates;
   * `minHeight` and `maxHeight` keep only marks between those heights above the floor (one
   * printed layer, a cut of the right depth).
   */
  z.object({
    ...base,
    type: z.literal("drawingMatches"),
    target: z.array(Point2).min(2).max(2000),
    closed: z.boolean().default(false),
    point: Point2.default([0, 0]),
    tolerance: z.number().finite().positive().max(10).default(0.03),
    minPrecision: z.number().finite().min(0).max(1).default(0.9),
    minCoverage: z.number().finite().min(0).max(1).default(0.9),
    pen: z
      .object({
        input: Id,
        threshold: z.number().finite(),
        down: z.enum(["above", "below"]).default("below"),
      })
      .optional(),
    tool: Id.optional(),
    minHeight: z.number().finite().optional(),
    maxHeight: z.number().finite().optional(),
  }),
  /**
   * The robot stays at the water surface: its centre never sinks more than `margin` m below
   * the sandbox's water level, and it never capsizes (pitch or roll past ±75°).
   */
  z.object({
    ...base,
    type: z.literal("stayAfloat"),
    margin: z.number().finite().nonnegative().max(100).default(0.05),
    fromMs: Ms.optional(),
  }),
  /** Depth below the water level stays within `tolerance` of `depth` from `fromMs` to `toMs`. */
  z.object({
    ...base,
    type: z.literal("depthHold"),
    depth: z.number().finite().min(-100).max(1000),
    tolerance: z.number().finite().positive().max(100).default(0.1),
    fromMs: Ms.default(0),
    toMs: PositiveMs.optional(),
  }),
  /** At least `minPercent` of the battery's charge is left when the run ends. */
  z.object({
    ...base,
    type: z.literal("batteryLeft"),
    minPercent: z.number().finite().min(0).max(100),
  }),
  /**
   * A robot vacuum's score: the share of floor cells (`cell` m squares) inside goal zone `zone`
   * that the robot's footprint (a circle of `radius` m around its centre) swept over during the
   * run is at least `minShare`.
   */
  z.object({
    ...base,
    type: z.literal("coverage"),
    zone: Id,
    radius: z.number().finite().positive().max(2).default(0.085),
    cell: z.number().finite().min(0.01).max(1).default(0.05),
    minShare: z.number().finite().min(0).max(1),
  }),
  /**
   * Odometry: when the run ends the robot is within `maxError` m of `position` and has been
   * still (under 1 cm/s) for `stillMs`. The reason gives the position error in cm.
   */
  z.object({
    ...base,
    type: z.literal("stopAt"),
    position: Point2,
    maxError: z.number().finite().positive().max(100),
    stillMs: Ms.default(500),
  }),
  /**
   * The robot follows scripted object `object` from `fromMs`: its distance (centre to centre on
   * the floor) stays between `min` and `max` m for at least `minShare` of the time.
   */
  z.object({
    ...base,
    type: z.literal("followDistance"),
    object: Id,
    min: NonNegative.max(100),
    max: z.number().finite().positive().max(100),
    minShare: z.number().finite().min(0).max(1).default(0.9),
    fromMs: Ms.optional(),
  }),
  /** The robot gets into every goal zone in `zones`, in that order unless `ordered: false`. */
  z.object({
    ...base,
    type: z.literal("visitZones"),
    zones: z.array(Id).min(1).max(64),
    ordered: z.boolean().default(true),
  }),
  /**
   * Rough terrain: at least `minWheels` of the robot's wheels touch the ground at least
   * `minShare` of the time after `fromMs` (a rocker-bogie keeps all six down).
   */
  z.object({
    ...base,
    type: z.literal("wheelsOnGround"),
    minWheels: z.number().int().min(1).max(64),
    minShare: z.number().finite().min(0).max(1).default(0.95),
    fromMs: Ms.optional(),
  }),
  /**
   * A convoy (A13): every robot after the first keeps a floor gap of `min`–`max` m (centre to
   * centre) to the robot in front of it (robot n follows robot n − 1) for at least `minShare`
   * of the samples after `fromMs`, and the leader travels at least `minDistance` m.
   */
  z.object({
    ...base,
    type: z.literal("platoon"),
    min: NonNegative.max(100),
    max: z.number().finite().positive().max(100),
    minShare: z.number().finite().min(0).max(1).default(0.9),
    minDistance: NonNegative.max(1000).default(1),
    fromMs: Ms.optional(),
  }),
  /**
   * A formation (D13): robot n holds `offsets[n - 1]` ([x, z], m, world frame) from robot 0
   * within `tolerance` m, all of them at least `altitude` m up when given, for at least
   * `minShare` of the samples after `fromMs`.
   */
  z.object({
    ...base,
    type: z.literal("formation"),
    offsets: z.array(Point2).min(1).max(14),
    tolerance: z.number().finite().positive().max(50),
    altitude: NonNegative.max(500).optional(),
    minShare: z.number().finite().min(0).max(1).default(0.8),
    fromMs: Ms.optional(),
  }),
  /** No two robots ever come closer than `min` m (centre to centre, in 3D) after `fromMs`. */
  z.object({
    ...base,
    type: z.literal("robotsApart"),
    min: z.number().finite().positive().max(100),
    fromMs: Ms.optional(),
  }),
  /**
   * Sumo (T15.25): object `object` (an opponent or a movable) leaves goal zone `zone` by
   * `maxMs` while the robot is still inside it. Its value is the time it went out, ms.
   */
  z.object({
    ...base,
    type: z.literal("pushOut"),
    object: Id,
    zone: Id,
    maxMs: PositiveMs.optional(),
  }),
  /** The robot never leaves goal zone `zone` after `fromMs` (its centre stays inside). */
  z.object({ ...base, type: z.literal("stayInZone"), zone: Id, fromMs: Ms.optional() }),
  /**
   * A timed run (T15.25): the clock starts when the robot crosses gate `start` (or at 0), and
   * stops when it reaches zone `finish` after passing `gates` and visiting `zones`, each in
   * order, after the start. Passes when that happens within `maxMs`; its value is the time, ms.
   * With `maxOffLine` (m), the chassis centre must stay that close to a floor line from the start
   * to the finish, so a line race cannot be won by cutting across the infield.
   */
  z.object({
    ...base,
    type: z.literal("lapTime"),
    start: Id.optional(),
    gates: z.array(Id).max(64).default([]),
    zones: z.array(Id).max(64).default([]),
    finish: Id,
    maxMs: PositiveMs.optional(),
    maxOffLine: z.number().finite().positive().max(10).optional(),
  }),
] as const;

export const Checkpoint = z.discriminatedUnion("type", [
  ...worldRules,
  /** Serial output contains `text` (by `withinMs`, if given). */
  z.object({
    ...base,
    type: z.literal("serialContains"),
    text: z.string().min(1),
    withinMs: PositiveMs.optional(),
  }),
  /** The pin, as an output, changes level at least `minTimes` times in some `withinMs` window. */
  z.object({
    ...base,
    type: z.literal("pinToggles"),
    pin: BoardPin,
    minTimes: z.number().int().positive(),
    withinMs: PositiveMs,
  }),
  /**
   * The pin, as an output, repeats with a period (rising edge to rising edge) between `minMs`
   * and `maxMs`, for at least `cycles` periods in a row.
   */
  z
    .object({
      ...base,
      type: z.literal("pinPeriod"),
      pin: BoardPin,
      minMs: PositiveMs,
      maxMs: PositiveMs,
      cycles: z.number().int().positive().default(2),
    })
    .refine((r) => r.minMs <= r.maxMs, { message: "minMs must not be more than maxMs" }),
  /**
   * The circuit goes through `steps` in order, each lasting between its `minMs` and `maxMs`.
   * Short transitions (under `SEQUENCE_GAP_MS`) where no step holds are allowed. Consecutive
   * steps should exclude each other (e.g. "yellow only", then "red only"). The first step may
   * start at any time from `fromMs`; the last step only needs its `minMs` before the run ends.
   */
  z.object({
    ...base,
    type: z.literal("sequence"),
    fromMs: Ms.optional(),
    steps: z.array(SequenceStep).min(1),
  }),
  /**
   * A part pin reaches `toNet` through wires, closed switches and resistors. `toNet` is a pin
   * like "uno:13", "r1:2", or a board pin alone ("13", "D13", "GND", "5V").
   */
  z.object({
    ...base,
    type: z.literal("partConnected"),
    part: z.string().min(1),
    pin: z.string().min(1),
    toNet: z.string().min(1),
  }),
  /** The pin is an output at the given level `afterMs` into the run. */
  z.object({
    ...base,
    type: z.literal("pinStateAfter"),
    pin: BoardPin,
    high: z.boolean(),
    afterMs: Ms,
  }),
  /**
   * The sketch publishes to `topic` (relative to the user's space, as the sketch writes it),
   * with a payload containing `text` if given, by `withinMs` if given.
   */
  z.object({
    ...base,
    type: z.literal("mqttPublishes"),
    topic: z.string().min(1),
    text: z.string().optional(),
    retain: z.boolean().optional(),
    withinMs: PositiveMs.optional(),
  }),
  /** The sketch has subscribed to a filter that matches `topic` by the end of the run. */
  z.object({
    ...base,
    type: z.literal("mqttSubscribes"),
    topic: z.string().min(1),
  }),
  /**
   * A part shows a state, e.g. `{ part: led1, lit: true }`. With `afterMs` the state is checked
   * at that time; without it, the part must reach the state at some point during the run.
   */
  z
    .object({
      ...base,
      type: z.literal("partState"),
      part: z.string().min(1),
      lit: z.boolean().optional(),
      active: z.boolean().optional(),
      afterMs: Ms.optional(),
    })
    .refine((r) => r.lit !== undefined || r.active !== undefined, {
      message: "partState needs lit or active",
    }),
]);
export type Checkpoint = z.infer<typeof Checkpoint>;

/**
 * Something the grader does during the run: change a part (press a button), or send the
 * sketch an MQTT message as a dashboard would (topic relative to the user's space).
 */
export const CheckpointInput = z.union([
  z.object({
    atMs: Ms,
    part: z.string().min(1),
    props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  }),
  z.object({
    atMs: Ms,
    topic: z
      .string()
      .min(1)
      .refine((t) => !/[+#]/.test(t), "no wildcards in a topic"),
    payload: z.string(),
    retain: z.boolean().default(false),
  }),
]);
export type CheckpointInput = z.infer<typeof CheckpointInput>;

export const Checkpoints = z
  .object({
    /** Simulated time to run the project for. */
    runMs: PositiveMs.default(2000),
    inputs: z.array(CheckpointInput).default([]),
    rules: z.array(Checkpoint).min(1),
    /**
     * Robot lessons: the sandbox the robot is graded in, so a learner cannot pass by editing
     * their own world. A sample sandbox id ("line-track", "maze") or a whole WorldSpec, which
     * the grader validates. Without it the project's own world is used.
     */
    world: z.union([z.string().min(1).max(64), z.record(z.string(), z.unknown())]).optional(),
    /** Seed for sensor noise in the sandbox (default 1, as in the playground). */
    seed: z
      .number()
      .int()
      .min(0)
      .max(2 ** 31)
      .optional(),
  })
  .superRefine((c, ctx) => {
    const late = (path: (string | number)[], ms: number | undefined) => {
      if (ms !== undefined && ms > c.runMs)
        ctx.addIssue({ code: "custom", path, message: `${ms} ms is after runMs (${c.runMs})` });
    };
    c.inputs.forEach((s, i) => late(["inputs", i, "atMs"], s.atMs));
    c.rules.forEach((r, i) => {
      if (r.type === "pinStateAfter" || r.type === "partState")
        late(["rules", i, "afterMs"], r.afterMs);
      if (r.type === "sequence") late(["rules", i, "fromMs"], r.fromMs);
      if (r.type === "pinToggles" || r.type === "serialContains" || r.type === "mqttPublishes")
        late(["rules", i, "withinMs"], r.withinMs);
      if ("fromMs" in r) late(["rules", i, "fromMs"], r.fromMs);
      if (r.type === "servoAngle") late(["rules", i, "afterMs"], r.afterMs);
      if (r.type === "withinTime") late(["rules", i, "minMs"], r.minMs);
    });
  });
export type Checkpoints = z.infer<typeof Checkpoints>;

/** Validate checkpoints read from lesson frontmatter. Throws a ZodError naming every problem. */
export function parseCheckpoints(data: unknown): Checkpoints {
  return Checkpoints.parse(data);
}

/** Whether grading needs the sketch running; wiring-only checks are decided from the circuit. */
export const needsRun = (c: Checkpoints) => c.rules.some((r) => r.type !== "partConnected");

/** Whether a rule is about the robot in its sandbox (it needs the physics world). */
export const isWorldRule = (r: Checkpoint): r is Extract<Checkpoint, { type: WorldRuleType }> =>
  (WORLD_RULES as readonly string[]).includes(r.type);

/** Whether grading needs the 3D sandbox. */
export const needsWorld = (c: Checkpoints) => c.rules.some(isWorldRule);

/** Transitions shorter than this between two sequence steps are ignored (PWM and tone() are
 * recognised within about 4 ms; a sketch switching LEDs takes microseconds). */
export const SEQUENCE_GAP_MS = 5;

const range = (min: number | undefined, max: number | undefined) =>
  min !== undefined && max !== undefined
    ? `${min}–${max} ms`
    : min !== undefined
      ? `at least ${min} ms`
      : max !== undefined
        ? `at most ${max} ms`
        : "";

const partWords = (w: { lit?: boolean; active?: boolean }) =>
  [
    w.lit !== undefined && (w.lit ? "lit" : "off"),
    w.active !== undefined && (w.active ? "active" : "inactive"),
  ]
    .filter(Boolean)
    .join(" and ");

/** Name of a sequence step for reasons: its `name`, or its conditions ("led1 lit, D8 low"). */
export function describeStep(step: SequenceStep): string {
  if (step.name) return step.name;
  return [
    ...Object.entries(step.parts ?? {}).map(([id, w]) => `${id} ${partWords(w)}`),
    ...Object.entries(step.pins ?? {}).map(([pin, a]) => `${pin} ${a}`),
  ].join(", ");
}

/** Allowed duration of a step in words, e.g. "300–3000 ms", or "" when any length is fine. */
export const stepRange = (step: SequenceStep) => range(step.minMs, step.maxMs);

/** One-line description of a rule for the lesson checklist. */
export function describeCheckpoint(rule: Checkpoint): string {
  if (rule.label) return rule.label;
  switch (rule.type) {
    case "serialContains":
      return `Serial prints "${rule.text}"${rule.withinMs ? ` within ${rule.withinMs} ms` : ""}`;
    case "pinToggles":
      return `${rule.pin} toggles at least ${rule.minTimes} times within ${rule.withinMs} ms`;
    case "pinPeriod":
      return `${rule.pin} repeats every ${rule.minMs}–${rule.maxMs} ms`;
    case "sequence":
      return rule.steps
        .map((s) => (stepRange(s) ? `${describeStep(s)} (${stepRange(s)})` : describeStep(s)))
        .join(", then ");
    case "partConnected":
      return `${rule.part} pin ${rule.pin} is connected to ${rule.toNet}`;
    case "pinStateAfter":
      return `${rule.pin} is ${rule.high ? "HIGH" : "LOW"} after ${rule.afterMs} ms`;
    case "mqttPublishes":
      return `Publishes${rule.text !== undefined ? ` "${rule.text}"` : ""} to "${rule.topic}"${rule.retain ? " (retained)" : ""}${rule.withinMs ? ` within ${rule.withinMs} ms` : ""}`;
    case "mqttSubscribes":
      return `Subscribes to "${rule.topic}"`;
    case "partState": {
      const when = rule.afterMs !== undefined ? ` after ${rule.afterMs} ms` : "";
      return `${rule.part} is ${partWords(rule)}${when}`;
    }
    case "reachZone":
      return `The robot reaches zone "${rule.zone}"${rule.stay ? " and stays there" : ""}`;
    case "noCollision":
      return "The robot never hits anything";
    case "followLine":
      return `The robot stays on the line ${Math.round(rule.minShare * 100)}% of the time`;
    case "withinTime":
      return `The robot reaches zone "${rule.zone}" within ${rule.maxMs / 1000} s`;
    case "pathError":
      return `The robot follows the path within ${rule.maxMean * 100} cm on average`;
    case "holdAltitude":
      return `The robot holds ${rule.altitude} m ± ${rule.tolerance} m`;
    case "maxTilt":
      return rule.body
        ? `"${rule.body}" never tilts more than ${rule.maxDeg}°`
        : `The robot never tilts more than ${rule.maxDeg}°`;
    case "holdHeading":
      return `The robot holds a heading of ${rule.heading}° ± ${rule.tolerance}°`;
    case "hover":
      return `The robot hovers at ${rule.altitude} m within ${rule.radius} m of its spot`;
    case "passGates":
      return `The robot passes gates ${rule.gates.join(", ")}${rule.ordered && rule.gates.length > 1 ? " in order" : ""}`;
    case "servoAngle":
      return `Joint ${rule.joint} is at ${rule.angle}° ± ${rule.tolerance}°${rule.afterMs !== undefined ? ` after ${rule.afterMs} ms` : " at the end"}`;
    case "objectInZone":
      return `"${rule.object}" ends up in zone "${rule.zone}"`;
    case "drawingMatches":
      return rule.tool
        ? `What ${rule.tool} marks matches the target shape`
        : "The drawing matches the target shape";
    case "stayAfloat":
      return "The robot stays afloat";
    case "depthHold":
      return `The robot holds a depth of ${rule.depth} m ± ${rule.tolerance} m`;
    case "batteryLeft":
      return `At least ${rule.minPercent}% of the battery is left`;
    case "coverage":
      return `The robot sweeps ${Math.round(rule.minShare * 100)}% of zone "${rule.zone}"`;
    case "stopAt":
      return `The robot stops within ${rule.maxError * 100} cm of (${rule.position.join(", ")})`;
    case "followDistance":
      return `The robot stays ${rule.min}–${rule.max} m from "${rule.object}"`;
    case "visitZones":
      return `The robot visits ${rule.zones.join(", ")}${rule.ordered && rule.zones.length > 1 ? " in order" : ""}`;
    case "wheelsOnGround":
      return `At least ${rule.minWheels} wheels stay on the ground`;
    case "platoon":
      return `Each robot follows the one ahead ${rule.min}–${rule.max} m behind`;
    case "formation":
      return `The robots hold their formation within ${rule.tolerance} m`;
    case "robotsApart":
      return `No two robots come closer than ${rule.min} m`;
    case "pushOut":
      return `"${rule.object}" is pushed out of "${rule.zone}"${rule.maxMs ? ` within ${rule.maxMs / 1000} s` : ""}`;
    case "stayInZone":
      return `The robot stays inside "${rule.zone}"`;
    case "lapTime":
      return `The robot finishes in "${rule.finish}"${rule.maxMs ? ` within ${rule.maxMs / 1000} s` : ""}`;
  }
}
