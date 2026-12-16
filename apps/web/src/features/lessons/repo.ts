import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { progress } from "@/db/schema";
import type { LessonProgress, ProgressMap } from "./progress";

const toEntry = (r: { steps: number[]; currentStep: number; updatedAt: Date }): LessonProgress => ({
  steps: r.steps,
  current: r.currentStep,
  updatedAt: r.updatedAt.getTime(),
});

export async function listProgress(db: Db, userId: string): Promise<ProgressMap> {
  const rows = await db.select().from(progress).where(eq(progress.userId, userId));
  return Object.fromEntries(rows.map((r) => [r.lessonId, toEntry(r)]));
}

/**
 * Adds `steps` to the user's finished steps for the lesson (never removes any, so two tabs
 * cannot undo each other) and moves the current step. `total` decides "completed".
 */
export async function saveProgress(
  db: Db,
  userId: string,
  lessonId: string,
  input: { steps: number[]; current: number },
  total: number,
): Promise<LessonProgress> {
  return db.transaction(async (tx) => {
    await tx.insert(progress).values({ userId, lessonId, status: "started" }).onConflictDoNothing();
    const [row] = await tx
      .select({ steps: progress.steps })
      .from(progress)
      .where(and(eq(progress.userId, userId), eq(progress.lessonId, lessonId)))
      .for("update");
    const steps = [...new Set([...(row?.steps ?? []), ...input.steps])].sort((a, b) => a - b);
    const [saved] = await tx
      .update(progress)
      .set({
        steps,
        currentStep: input.current,
        status: steps.length >= total ? "completed" : "started",
        // The first time every step is done; later visits keep it.
        completedAt:
          steps.length >= total
            ? sql`coalesce(${progress.completedAt}, now())`
            : progress.completedAt,
        updatedAt: sql`now()`,
      })
      .where(and(eq(progress.userId, userId), eq(progress.lessonId, lessonId)))
      .returning();
    return toEntry(saved!);
  });
}
