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
  return sim && (SIM_PINS as string[]).includes(sim) ? (sim as CheckpointPin) : undefined;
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

export const Checkpoint = z.discriminatedUnion("type", [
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
    });
  });
export type Checkpoints = z.infer<typeof Checkpoints>;

/** Validate checkpoints read from lesson frontmatter. Throws a ZodError naming every problem. */
export function parseCheckpoints(data: unknown): Checkpoints {
  return Checkpoints.parse(data);
}

/** Whether grading needs the sketch running; wiring-only checks are decided from the circuit. */
export const needsRun = (c: Checkpoints) => c.rules.some((r) => r.type !== "partConnected");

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
  }
}
