/** Quiz scores: validation without a database; storage needs DATABASE_URL and skips otherwise. */
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db";
import { progress, quizScores } from "@/db/schema";
import { DB_URL, limiter, people, request } from "../platform/testing";
import { putQuiz, scoreQuiz } from "./quizScore";
import { saveProgress } from "./repo";

const BLINK = "arduino-basics/01-blink";
const keys = new Map([[BLINK, [1, 0, 2]]]);

describe("quiz scoring", () => {
  it("scores on the server against the key", () => {
    expect(scoreQuiz([1, 0, 2], [1, 0, 2])).toBe(3);
    expect(scoreQuiz([1, 0, 2], [1, 1, 1])).toBe(1);
  });

  it("does nothing signed out and validates before touching the database", async () => {
    const off = await putQuiz(
      { db: undefined, user: null, keys, writes: limiter() },
      request({ lessonId: BLINK, answers: [1, 0, 2] }, "PUT"),
    );
    expect(await off.json()).toEqual({ saved: false });
    const c = {
      db: {} as Db,
      user: { id: "u", name: null, email: null, image: null, role: "learner" as const },
      keys,
      writes: limiter(),
    };
    expect((await putQuiz(c, request({ lessonId: BLINK, answers: [1] }, "PUT"))).status).toBe(400);
    expect(
      (await putQuiz(c, request({ lessonId: "arduino-basics/02-x", answers: [1] }, "PUT"))).status,
    ).toBe(404);
    expect(
      (await putQuiz(c, request({ lessonId: BLINK, answers: [-1, 0, 2] }, "PUT"))).status,
    ).toBe(400);
  });
});

describe.skipIf(!DB_URL)("quiz scores and completion time (database)", () => {
  let db: Db;
  const who = people(() => db);
  beforeAll(() => {
    db = createDb(DB_URL!);
  });
  afterAll(async () => {
    await who.cleanup();
    await db.$client.end();
  });

  it("keeps the latest answers with the server's score", async () => {
    const u = await who.add();
    const c = { db, user: u, keys, writes: limiter() };
    expect(
      await (await putQuiz(c, request({ lessonId: BLINK, answers: [0, 0, 0] }, "PUT"))).json(),
    ).toEqual({
      saved: true,
      score: 1,
      total: 3,
    });
    await putQuiz(c, request({ lessonId: BLINK, answers: [1, 0, 2] }, "PUT"));
    const [row] = await db.select().from(quizScores).where(eq(quizScores.userId, u.id));
    expect(row).toMatchObject({ score: 3, total: 3, answers: [1, 0, 2] });
  });

  it("records when a lesson was first completed and keeps it", async () => {
    const u = await who.add();
    const at = () =>
      db
        .select({ t: progress.completedAt })
        .from(progress)
        .where(and(eq(progress.userId, u.id), eq(progress.lessonId, BLINK)));
    await saveProgress(db, u.id, BLINK, { steps: [1], current: 2 }, 3);
    expect((await at())[0]!.t).toBeNull();
    await saveProgress(db, u.id, BLINK, { steps: [2, 3], current: 3 }, 3);
    const first = (await at())[0]!.t;
    expect(first).toBeInstanceOf(Date);
    await saveProgress(db, u.id, BLINK, { steps: [3], current: 1 }, 3);
    expect((await at())[0]!.t).toEqual(first);
  });
});
