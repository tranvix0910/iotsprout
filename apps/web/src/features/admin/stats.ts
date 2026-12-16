import { count, countDistinct, eq, gte, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { progress, submissions, users } from "@/db/schema";

const WEEK_MS = 7 * 24 * 3600 * 1000;

/** Monday 00:00 UTC of the week `d` falls in. */
export function weekStart(d: Date): Date {
  const day = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
}

export interface LessonStat {
  lessonId: string;
  started: number;
  completed: number;
  /** Learners who started but did not finish, by the step they were last on. */
  stuckAt: { step: number; learners: number }[];
}

export interface Stats {
  totalUsers: number;
  /** The last `weeks` weeks, oldest first; `weekOf` is the Monday (UTC), as YYYY-MM-DD. */
  weekly: { weekOf: string; signUps: number; activeLearners: number }[];
  lessons: LessonStat[];
  checkpoints: { lessonId: string; checkpointId: string; attempts: number; failed: number }[];
}

/**
 * Aggregates only: every query groups, none returns a user id. "Active" means the learner's
 * progress in some lesson was updated that week; progress keeps one row per lesson, so a
 * learner who later works on the same lesson again counts only in the newer week.
 */
export async function learningStats(db: Db, now = new Date(), weeks = 8): Promise<Stats> {
  const first = new Date(weekStart(now).getTime() - (weeks - 1) * WEEK_MS);
  const week = (col: typeof users.createdAt | typeof progress.updatedAt) =>
    sql<string>`to_char(date_trunc('week', ${col}), 'YYYY-MM-DD')`;

  const [[total], signUps, active, lessonRows, stuckRows, cpRows] = await Promise.all([
    db.select({ n: count() }).from(users),
    db
      .select({ weekOf: week(users.createdAt), n: count() })
      .from(users)
      .where(gte(users.createdAt, first))
      .groupBy(sql`1`),
    db
      .select({ weekOf: week(progress.updatedAt), n: countDistinct(progress.userId) })
      .from(progress)
      .where(gte(progress.updatedAt, first))
      .groupBy(sql`1`),
    db
      .select({
        lessonId: progress.lessonId,
        started: count(),
        completed: sql<number>`count(*) filter (where ${progress.status} = 'completed')`.mapWith(
          Number,
        ),
      })
      .from(progress)
      .groupBy(progress.lessonId),
    db
      .select({ lessonId: progress.lessonId, step: progress.currentStep, n: count() })
      .from(progress)
      .where(eq(progress.status, "started"))
      .groupBy(progress.lessonId, progress.currentStep),
    db
      .select({
        lessonId: submissions.lessonId,
        checkpointId: submissions.checkpointId,
        attempts: count(),
        failed: sql<number>`count(*) filter (where not ${submissions.passed})`.mapWith(Number),
      })
      .from(submissions)
      .groupBy(submissions.lessonId, submissions.checkpointId),
  ]);

  const su = new Map(signUps.map((r) => [r.weekOf, r.n]));
  const ac = new Map(active.map((r) => [r.weekOf, r.n]));
  const weekly = Array.from({ length: weeks }, (_, i) => {
    const weekOf = new Date(first.getTime() + i * WEEK_MS).toISOString().slice(0, 10);
    return { weekOf, signUps: su.get(weekOf) ?? 0, activeLearners: ac.get(weekOf) ?? 0 };
  });

  const stuck = new Map<string, { step: number; learners: number }[]>();
  for (const r of stuckRows)
    stuck.set(r.lessonId, [...(stuck.get(r.lessonId) ?? []), { step: r.step, learners: r.n }]);
  const lessons = lessonRows
    .map((r) => ({
      ...r,
      stuckAt: (stuck.get(r.lessonId) ?? []).sort((a, b) => a.step - b.step),
    }))
    .sort((a, b) => a.lessonId.localeCompare(b.lessonId));

  return {
    totalUsers: total?.n ?? 0,
    weekly,
    lessons,
    checkpoints: cpRows.sort(
      (a, b) =>
        a.lessonId.localeCompare(b.lessonId) || a.checkpointId.localeCompare(b.checkpointId),
    ),
  };
}

/** The step most learners who did not finish stopped on (the earliest on a tie). */
export const dropOffStep = (l: LessonStat) =>
  l.stuckAt.reduce<{ step: number; learners: number } | undefined>(
    (best, s) => (!best || s.learners > best.learners ? s : best),
    undefined,
  );

/** Completions per course, summed from the lessons (lesson ids are "<course>/<lesson>"). */
export function perCourse(lessons: LessonStat[]) {
  const m = new Map<string, { started: number; completed: number }>();
  for (const l of lessons) {
    const c = l.lessonId.split("/")[0]!;
    const e = m.get(c) ?? { started: 0, completed: 0 };
    e.started += l.started;
    e.completed += l.completed;
    m.set(c, e);
  }
  return [...m].sort().map(([course, v]) => ({ course, ...v }));
}
