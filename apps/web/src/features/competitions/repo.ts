import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { competitionRuns, users } from "@/db/schema";

export interface BoardEntry {
  rank: number;
  /** A public handle, or "Learner" for accounts without one: leaderboards show no emails. */
  name: string;
  timeMs: number;
  submittedAt: Date;
  /** This row is the viewer's own. */
  you: boolean;
}

const TOP = 50;

/** The top runs, fastest first (ties: earliest first); suspended accounts are left out. */
export async function leaderboard(
  db: Db,
  competition: string,
  viewerId: string | undefined,
): Promise<BoardEntry[]> {
  const rows = await db
    .select({
      userId: competitionRuns.userId,
      handle: users.handle,
      timeMs: competitionRuns.timeMs,
      submittedAt: competitionRuns.submittedAt,
    })
    .from(competitionRuns)
    .innerJoin(users, eq(users.id, competitionRuns.userId))
    .where(and(eq(competitionRuns.competition, competition), isNull(users.suspendedAt)))
    .orderBy(asc(competitionRuns.timeMs), asc(competitionRuns.submittedAt))
    .limit(TOP);
  return rows.map((r, i) => ({
    rank: i + 1,
    name: r.handle ? `@${r.handle}` : "Learner",
    timeMs: r.timeMs,
    submittedAt: r.submittedAt,
    you: r.userId === viewerId,
  }));
}

/**
 * Records an accepted run. It replaces the user's entry only when faster; returns the user's
 * best time after the write.
 */
export async function saveRun(
  db: Db,
  run: { userId: string; competition: string; timeMs: number; code: string; codeHash: string },
): Promise<number> {
  const [row] = await db
    .insert(competitionRuns)
    .values(run)
    .onConflictDoUpdate({
      target: [competitionRuns.userId, competitionRuns.competition],
      set: {
        timeMs: run.timeMs,
        code: run.code,
        codeHash: run.codeHash,
        submittedAt: sql`now()`,
      },
      setWhere: lt(sql`excluded.time_ms`, competitionRuns.timeMs),
    })
    .returning({ timeMs: competitionRuns.timeMs });
  if (row) return row.timeMs;
  // Not faster: the update was skipped, so read the standing best.
  const [best] = await db
    .select({ timeMs: competitionRuns.timeMs })
    .from(competitionRuns)
    .where(
      and(eq(competitionRuns.userId, run.userId), eq(competitionRuns.competition, run.competition)),
    );
  return best!.timeMs;
}
