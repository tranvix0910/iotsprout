/**
 * Progress routes. Validation runs without a database; the save tests need DATABASE_URL
 * (migrated) and skip otherwise, like the project route tests.
 */
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db";
import { progress, users } from "@/db/schema";
import { createRateLimiter } from "../auth/rateLimit";
import { getProgress, putProgress, type ProgressCtx } from "./handlers";

const quiz = [{ answer: 1 }, { answer: [0, 2] }];
const lessons = new Map([
  ["arduino-basics/01-blink", { steps: 3, quiz }],
  ["arduino-basics/02-digital-output", { steps: 3, quiz }],
]);
const ctx = (db: Db | undefined, userId: string | undefined, limit = 1000): ProgressCtx => ({
  db,
  userId,
  writes: createRateLimiter({ limit, windowMs: 60_000 }),
  lessons,
});
const put = (body: unknown, type = "application/json") =>
  new Request("http://test/api/progress", {
    method: "PUT",
    headers: { "content-type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const ok = { lessonId: "arduino-basics/01-blink", steps: [1], current: 2 };

describe("progress routes without a database", () => {
  const fakeDb = {} as Db;

  it("says when progress cannot be saved", async () => {
    expect(await (await getProgress(ctx(undefined, "u"))).json()).toEqual({ signedIn: false });
    expect(await (await getProgress(ctx(fakeDb, undefined))).json()).toEqual({ signedIn: false });
    expect((await putProgress(ctx(undefined, "u"), put(ok))).status).toBe(503);
    expect((await putProgress(ctx(fakeDb, undefined), put(ok))).status).toBe(401);
  });

  it("rejects bad bodies before touching the database", async () => {
    const c = ctx(fakeDb, "u");
    expect((await putProgress(c, put(ok, "text/plain"))).status).toBe(415);
    expect((await putProgress(c, put("{nope"))).status).toBe(400);
    expect((await putProgress(c, put({ ...ok, extra: 1 }))).status).toBe(400);
    expect((await putProgress(c, put({ ...ok, steps: [0] }))).status).toBe(400);
    expect((await putProgress(c, put({ ...ok, lessonId: "../etc" }))).status).toBe(400);
    expect((await putProgress(c, put({ ...ok, lessonId: "arduino-basics/99-x" }))).status).toBe(
      404,
    );
    expect((await putProgress(c, put({ ...ok, steps: [4] }))).status).toBe(400);
    expect((await putProgress(c, put({ ...ok, current: 4 }))).status).toBe(400);
    expect((await putProgress(c, put("x".repeat(5000)))).status).toBe(413);
    expect((await putProgress(c, put({ ...ok, answers: [[1]] }))).status).toBe(400);
    expect((await putProgress(c, put({ ...ok, answers: [[1], [99]] }))).status).toBe(400);
    expect((await putProgress(c, put({ ...ok, quiz: { right: 2, total: 2 } }))).status).toBe(400);
  });

  it("rate-limits per user", async () => {
    const c = ctx(fakeDb, "u", 1);
    await putProgress(c, put({ ...ok, steps: [9] }));
    expect((await putProgress(c, put(ok))).status).toBe(429);
  });
});

const url = process.env.DATABASE_URL;
describe.skipIf(!url)("progress routes (database)", () => {
  const ids = { alice: crypto.randomUUID(), bob: crypto.randomUUID() };
  let db: Db;
  beforeAll(async () => {
    db = createDb(url!);
    await db.insert(users).values([
      { id: ids.alice, email: `${ids.alice}@test.local` },
      { id: ids.bob, email: `${ids.bob}@test.local` },
    ]);
  });
  afterAll(async () => {
    await db.delete(users).where(inArray(users.id, [ids.alice, ids.bob]));
    await db.$client.end();
  });

  it("saves finished steps, never forgets one, and marks the lesson completed", async () => {
    const c = ctx(db, ids.alice);
    let res = await putProgress(c, put({ ...ok, steps: [1, 2], current: 3 }));
    expect(res.status).toBe(200);
    expect((await res.json()).progress).toMatchObject({ steps: [1, 2], current: 3 });
    // A stale tab that only knows step 1 adds nothing and removes nothing.
    res = await putProgress(c, put({ ...ok, steps: [1], current: 1 }));
    expect((await res.json()).progress).toMatchObject({ steps: [1, 2], current: 1 });
    await putProgress(c, put({ ...ok, steps: [3], current: 3 }));

    const all = (await (await getProgress(c)).json()).progress;
    expect(all[ok.lessonId]).toMatchObject({ steps: [1, 2, 3], current: 3 });
    const [row] = await db
      .select({ status: progress.status })
      .from(progress)
      .where(inArray(progress.userId, [ids.alice]));
    expect(row?.status).toBe("completed");
  });

  it("scores the quiz on the server and keeps the best result", async () => {
    const c = ctx(db, ids.bob);
    const lessonId = "arduino-basics/02-digital-output";
    const send = (answers: number[][]) =>
      putProgress(c, put({ lessonId, steps: [], current: 1, answers }));
    let res = await send([[1], [0]]);
    expect((await res.json()).progress.quiz).toEqual({ right: 1, total: 2 });
    res = await send([[1], [2, 0]]);
    expect((await res.json()).progress.quiz).toEqual({ right: 2, total: 2 });
    // A worse attempt later does not lower the stored score.
    res = await send([[0], [0]]);
    expect((await res.json()).progress.quiz).toEqual({ right: 2, total: 2 });
    // Progress without answers leaves the score alone.
    res = await putProgress(c, put({ lessonId, steps: [1], current: 2 }));
    expect((await res.json()).progress.quiz).toEqual({ right: 2, total: 2 });
    const all = (await (await getProgress(c)).json()).progress;
    expect(all[lessonId].quiz).toEqual({ right: 2, total: 2 });
    await db.delete(progress).where(inArray(progress.userId, [ids.bob]));
  });

  it("keeps each user's progress to themselves", async () => {
    await putProgress(ctx(db, ids.alice), put(ok));
    const bob = (await (await getProgress(ctx(db, ids.bob))).json()).progress;
    expect(bob).toEqual({});
  });
});
