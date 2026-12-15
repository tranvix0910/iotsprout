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
 * ```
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

/** "D13", "13" or "A0" → the simulator's pin name ("D13", "A0"). */
const BoardPin = z.string().transform((s, ctx): CheckpointPin => {
  const sim = unoSimPin(/^D\d+$/.test(s) ? s.slice(1) : s);
  if (sim && SIM_PINS.includes(sim)) return sim as CheckpointPin;
  ctx.addIssue({ code: "custom", message: `Unknown board pin "${s}" (use D0–D13 or A0–A5)` });
  return z.NEVER;
});

const Ms = z.number().finite().nonnegative().max(MAX_RUN_MS);
const PositiveMs = z.number().finite().positive().max(MAX_RUN_MS);

/** Optional text shown in the checklist instead of the generated description. */
const base = { label: z.string().min(1).optional() };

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

/** Something the grader does to the circuit during the run, e.g. press a button. */
export const CheckpointInput = z.object({
  atMs: Ms,
  part: z.string().min(1),
  props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});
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
      if (r.type === "pinToggles" || r.type === "serialContains")
        late(["rules", i, "withinMs"], r.withinMs);
    });
  });
export type Checkpoints = z.infer<typeof Checkpoints>;

/** Validate checkpoints read from lesson frontmatter. Throws a ZodError naming every problem. */
export function parseCheckpoints(data: unknown): Checkpoints {
  return Checkpoints.parse(data);
}

/** One-line description of a rule for the lesson checklist. */
export function describeCheckpoint(rule: Checkpoint): string {
  if (rule.label) return rule.label;
  switch (rule.type) {
    case "serialContains":
      return `Serial prints "${rule.text}"${rule.withinMs ? ` within ${rule.withinMs} ms` : ""}`;
    case "pinToggles":
      return `${rule.pin} toggles at least ${rule.minTimes} times within ${rule.withinMs} ms`;
    case "partConnected":
      return `${rule.part} pin ${rule.pin} is connected to ${rule.toNet}`;
    case "pinStateAfter":
      return `${rule.pin} is ${rule.high ? "HIGH" : "LOW"} after ${rule.afterMs} ms`;
    case "partState": {
      const states = [
        rule.lit !== undefined && (rule.lit ? "lit" : "off"),
        rule.active !== undefined && (rule.active ? "active" : "inactive"),
      ].filter(Boolean);
      const when = rule.afterMs !== undefined ? ` after ${rule.afterMs} ms` : "";
      return `${rule.part} is ${states.join(" and ")}${when}`;
    }
  }
}
