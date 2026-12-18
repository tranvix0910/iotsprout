import type { Project } from "@iotsprout/circuit";

/** A robot project's robot and sandbox, stored next to its circuit (untrusted until parsed). */
export function robotOf(project: Project): { robot: unknown; world: unknown } | undefined {
  const p = project as Project & { robot?: unknown; world?: unknown };
  return p.robot && p.world ? { robot: p.robot, world: p.world } : undefined;
}
