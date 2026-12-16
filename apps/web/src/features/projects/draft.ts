import type { Project } from "@iotsprout/circuit";
import { StoredProject } from "./validate";

/** Unsaved work kept in the browser, one per saved project plus one for a new project. */
export interface Draft {
  name: string;
  project: Project;
  savedAt: number;
}

type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const draftKey = (projectId: string | undefined) =>
  `iotsprout:draft:v1:${projectId ?? "new"}`;

export function loadDraft(storage: KV, key: string): Draft | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(storage.getItem(key) ?? "null");
  } catch {
    raw = null;
  }
  if (!raw || typeof raw !== "object") return undefined;
  const { name, project, savedAt } = raw as Partial<Draft>;
  const parsed = StoredProject.safeParse(project);
  if (typeof name !== "string" || !parsed.success) {
    // A draft from an older version or a corrupt one would fail on every load; drop it.
    storage.removeItem(key);
    return undefined;
  }
  return { name, project: parsed.data, savedAt: typeof savedAt === "number" ? savedAt : 0 };
}

/** False when the browser refuses (storage full or blocked); the work is then only in memory. */
export function saveDraft(storage: KV, key: string, draft: Omit<Draft, "savedAt">): boolean {
  try {
    storage.setItem(key, JSON.stringify({ ...draft, savedAt: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(storage: KV, key: string) {
  try {
    storage.removeItem(key);
  } catch {
    // Storage blocked: nothing was saved either.
  }
}

/** What "unsaved changes" compares: the name and the whole project, code included. */
export const snapshot = (name: string, project: Project) => JSON.stringify([name, project]);
