import { z } from "zod";
import { BOARD_IDS } from "./parts/types";

/** A reference to one pin of one part, e.g. { part: "led1", pin: "A" }. */
export const PinRef = z.object({ part: z.string().min(1), pin: z.string().min(1) });
export type PinRef = z.infer<typeof PinRef>;

export const Part = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  x: z.number(),
  y: z.number(),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
  /** Part-specific settings, e.g. { resistance: 220 } or { color: "red" }. */
  props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
});
export type Part = z.infer<typeof Part>;

export const Wire = z.object({
  id: z.string().min(1),
  from: PinRef,
  to: PinRef,
  color: z.string().default("green"),
  /** Bend points between the two ends, in canvas coordinates. */
  points: z.array(z.tuple([z.number(), z.number()])).default([]),
});
export type Wire = z.infer<typeof Wire>;

export const Project = z
  .object({
    version: z.literal(1),
    board: z.enum(BOARD_IDS),
    parts: z.array(Part),
    wires: z.array(Wire),
    code: z.string(),
  })
  .superRefine((p, ctx) => {
    const ids = new Set<string>();
    for (const [i, part] of p.parts.entries()) {
      if (ids.has(part.id))
        ctx.addIssue({
          code: "custom",
          path: ["parts", i, "id"],
          message: `Duplicate part id "${part.id}"`,
        });
      ids.add(part.id);
    }
    for (const [i, w] of p.wires.entries()) {
      for (const end of ["from", "to"] as const) {
        if (!ids.has(w[end].part)) {
          ctx.addIssue({
            code: "custom",
            path: ["wires", i, end, "part"],
            message: `Wire ${w.id} points to unknown part "${w[end].part}"`,
          });
        }
      }
    }
  });
export type Project = z.infer<typeof Project>;

/** Parse a project from JSON text. Throws a ZodError that names every problem. */
export function parseProject(json: string): Project {
  return Project.parse(JSON.parse(json));
}

export function serializeProject(project: Project): string {
  return JSON.stringify(Project.parse(project), null, 2);
}
