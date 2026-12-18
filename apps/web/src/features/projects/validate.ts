import { PARTS, Project } from "@iotsprout/circuit";
import { robotProjectFields } from "@iotsprout/world/spec";
import { z } from "zod";

/** Largest project body accepted, as JSON text. The sketch alone may be 64 KB. */
export const MAX_PROJECT_BYTES = 512 * 1024;

/**
 * A project the canvas can open: the circuit schema, plus every part type must exist. Robot
 * projects also store their robot (any saved RobotSpec version, upgraded on read) and their
 * sandbox next to the circuit.
 */
export const StoredProject = Project.safeExtend(robotProjectFields).superRefine((p, ctx) => {
  for (const [i, part] of p.parts.entries())
    if (!(part.type in PARTS))
      ctx.addIssue({
        code: "custom",
        path: ["parts", i, "type"],
        message: `Unknown part type "${part.type}"`,
      });
});

/** A stored project: a circuit Project, plus `robot` and `world` on robot projects. */
export type StoredProject = z.output<typeof StoredProject>;

export const ProjectName = z.string().trim().min(1, "Give the project a name.").max(100);

export const CreateBody = z.strictObject({ name: ProjectName, data: StoredProject });
export const UpdateBody = z
  .strictObject({ name: ProjectName, data: StoredProject, isPublic: z.boolean() })
  .partial()
  .refine((b) => Object.keys(b).length > 0, "Nothing to update.");
export const ForkBody = z.strictObject({ name: ProjectName }).partial();

/** One readable line per problem, e.g. "parts.2.type: Unknown part type "x"". */
export function describeIssues(error: z.ZodError): string[] {
  return error.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message));
}

/** Reads a `.sprout.json` file's text into a project, or the list of problems. */
export function parseProjectFile(
  text: string,
): { ok: true; project: StoredProject } | { ok: false; errors: string[] } {
  if (text.length > MAX_PROJECT_BYTES)
    return { ok: false, errors: ["The file is too large (512 KB at most)."] };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["The file is not valid JSON."] };
  }
  const r = StoredProject.safeParse(json);
  return r.success ? { ok: true, project: r.data } : { ok: false, errors: describeIssues(r.error) };
}

/** File name for an export: "Traffic light" → "traffic-light.sprout.json". */
export function exportFileName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "project"}.sprout.json`;
}

/** Project name from an imported file name: "traffic-light.sprout.json" → "traffic light". */
export function nameFromFileName(file: string): string {
  const base = file
    .replace(/(\.sprout)?\.json$/i, "")
    .replace(/[-_]+/g, " ")
    .trim();
  return base.slice(0, 100) || "Imported project";
}
