/**
 * Learning statistics on a database of their own: exact numbers for a seeded set, and the
 * query time with 100k progress rows. Skipped without DATABASE_URL.
 */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { progress, submissions, users } from "@/db/schema";
import { emptyProject } from "../canvas/store";
import { DB_URL, isolatedDb } from "../platform/testing";
import { dropOffStep, learningStats, perCourse, weekStart } from "./stats";

const NOW = new Date("2026-03-18T12:00:00Z"); // a Wednesday; its week starts 2026-03-16
const day = (iso: string) => new Date(`${iso}T10:00:00Z`);

describe("weekStart", () => {
  it("is Monday 00:00 UTC", () => {
    expect(weekStart(NOW).toISOString()).toBe("2026-03-16T00:00:00.000Z");
    expect(weekStart(new Date("2026-03-16T00:00:00Z")).toISOString()).toBe(
      "2026-03-16T00:00:00.000Z",
    );
    expect(weekStart(new Date("2026-03-22T23:59:59Z")).toISOString()).toBe(
      "2026-03-16T00:00:00.000Z",
    );
  });
});

describe.skipIf(!DB_URL)("learning statistics (database)", () => {
  let db: Db;
  let drop: () => Promise<void>;
  beforeAll(async () => {
    ({ db, drop } = await isolatedDb(DB_URL!));
  }, 60_000);
  afterAll(() => drop());

  it("matches a seeded database exactly", async () => {
    // u1, u2 signed up this week; u3 last week; u4 long ago (outside the 8 weeks).
    await db.insert(users).values([
      { id: "u1", email: "u1@t", createdAt: day("2026-03-16") },
      { id: "u2", email: "u2@t", createdAt: day("2026-03-17") },
      { id: "u3", email: "u3@t", createdAt: day("2026-03-10") },
      { id: "u4", email: "u4@t", createdAt: day("2025-06-01") },
    ]);
    const blink = "arduino-basics/01-blink";
    const button = "arduino-basics/03-push-button";
    await db.insert(progress).values([
      {
        userId: "u1",
        lessonId: blink,
        status: "completed",
        steps: [1, 2, 3],
        currentStep: 3,
        updatedAt: day("2026-03-17"),
      },
      {
        userId: "u2",
        lessonId: blink,
        status: "started",
        steps: [1],
        currentStep: 2,
        updatedAt: day("2026-03-17"),
      },
      {
        userId: "u3",
        lessonId: blink,
        status: "started",
        steps: [1],
        currentStep: 2,
        updatedAt: day("2026-03-11"),
      },
      {
        userId: "u4",
        lessonId: blink,
        status: "started",
        steps: [],
        currentStep: 1,
        updatedAt: day("2026-03-12"),
      },
      {
        userId: "u1",
        lessonId: button,
        status: "started",
        steps: [1, 2],
        currentStep: 3,
        updatedAt: day("2026-03-18"),
      },
      {
        userId: "u3",
        lessonId: button,
        status: "completed",
        steps: [1, 2, 3],
        currentStep: 3,
        updatedAt: day("2026-02-01"),
      },
    ]);
    const sub = (userId: string, checkpointId: string, passed: boolean) => ({
      userId,
      lessonId: blink,
      checkpointId,
      passed,
      data: emptyProject(),
    });
    await db
      .insert(submissions)
      .values([
        sub("u1", "wired", false),
        sub("u1", "wired", true),
        sub("u2", "wired", false),
        sub("u2", "blinks", false),
      ]);

    const s = await learningStats(db, NOW, 8);
    expect(s.totalUsers).toBe(4);
    expect(s.weekly).toHaveLength(8);
    expect(s.weekly[0]!.weekOf).toBe("2026-01-26");
    expect(s.weekly.at(-1)).toEqual({ weekOf: "2026-03-16", signUps: 2, activeLearners: 2 });
    expect(s.weekly.at(-2)).toEqual({ weekOf: "2026-03-09", signUps: 1, activeLearners: 2 });
    expect(s.weekly.find((w) => w.weekOf === "2026-01-26")).toEqual({
      weekOf: "2026-01-26",
      signUps: 0,
      activeLearners: 1,
    });
    expect(s.lessons).toEqual([
      {
        lessonId: blink,
        started: 4,
        completed: 1,
        stuckAt: [
          { step: 1, learners: 1 },
          { step: 2, learners: 2 },
        ],
      },
      { lessonId: button, started: 2, completed: 1, stuckAt: [{ step: 3, learners: 1 }] },
    ]);
    expect(dropOffStep(s.lessons[0]!)).toEqual({ step: 2, learners: 2 });
    expect(perCourse(s.lessons)).toEqual([{ course: "arduino-basics", started: 6, completed: 2 }]);
    expect(s.checkpoints).toEqual([
      { lessonId: blink, checkpointId: "blinks", attempts: 1, failed: 1 },
      { lessonId: blink, checkpointId: "wired", attempts: 3, failed: 2 },
    ]);
    // Aggregates only: no user id anywhere in the result.
    expect(JSON.stringify(s)).not.toMatch(/"u[1-4]"/);
  });

  it("answers in under 1 s with 100k progress rows", async () => {
    await db.execute(sql`
      insert into users (id, email, created_at)
      select 'bulk' || g, 'bulk' || g || '@t', now() - (g % 400) * interval '1 day'
      from generate_series(1, 10000) g`);
    await db.execute(sql`
      insert into progress (user_id, lesson_id, status, steps, current_step, updated_at)
      select 'bulk' || u, 'arduino-basics/l' || l,
             case when (u + l) % 3 = 0 then 'completed' else 'started' end,
             '[1]'::jsonb, 1 + (u + l) % 4, now() - ((u * l) % 120) * interval '1 day'
      from generate_series(1, 10000) u, generate_series(1, 10) l`);
    await db.execute(sql`analyze`);
    const [row] = (await db.execute(sql`select count(*)::int as n from progress`)).rows as {
      n: number;
    }[];
    const n = row!.n;
    expect(n).toBeGreaterThanOrEqual(100_000);
    await learningStats(db); // warm the pool
    const t = performance.now();
    const s = await learningStats(db);
    const ms = performance.now() - t;
    expect(s.lessons.length).toBeGreaterThanOrEqual(10);
    expect(ms).toBeLessThan(1000);
  }, 120_000);
});
