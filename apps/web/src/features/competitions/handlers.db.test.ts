/**
 * Competition routes against a real PostgreSQL (DATABASE_URL, migrated). The grader is
 * stubbed here, except in the last test, which compiles (COMPILER_URL) and re-runs a real
 * sumo sketch on the server path.
 */
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { GradeResult } from "@iotsprout/grader";
import { createDb, type Db } from "@/db";
import { users } from "@/db/schema";
import { createRateLimiter } from "../auth/rateLimit";
import { serverRunner } from "./runner";
import * as h from "./handlers";
import { OFFICIAL } from "./official";

const url = process.env.DATABASE_URL;
const ids = { a: crypto.randomUUID(), b: crypto.randomUUID(), s: crypto.randomUUID() };
let db: Db;

/** A stub grader: the sketch's code is a number, the time it "takes"; "fail" fails. */
function ctx(userId: string | undefined, limit = 100): h.Ctx {
  return {
    db,
    userId,
    runs: createRateLimiter({ limit, windowMs: 60_000 }),
    compile: async (code) =>
      code === "broken" ? { ok: false, message: "expected ';'" } : { ok: true, hex: code },
    grade: async (_p, hex): Promise<GradeResult> => {
      const passed = hex !== "fail";
      const rule = { type: "pushOut", object: "opponent", zone: "ring" } as never;
      return {
        passed,
        results: [
          {
            rule,
            description: "The opponent is pushed out",
            passed,
            reason: passed ? "out" : "stayed inside",
            ...(passed ? { value: Number(hex) } : {}),
          },
        ],
      };
    },
    official: (id) => ({ ...OFFICIAL[id], project: OFFICIAL[id].project() }),
  };
}
const post = (body: unknown, type = "application/json") =>
  new Request("http://test/api/competitions/sumo", {
    method: "POST",
    headers: { "content-type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const board = async (viewer?: string) =>
  (await (await h.getBoard(ctx(viewer), "sumo")).json()) as {
    entries: { name: string; timeMs: number; you: boolean; rank: number }[];
  };

describe.skipIf(!url)("competition routes (database)", { timeout: 120_000 }, () => {
  beforeAll(async () => {
    db = createDb(url!);
    await db.insert(users).values([
      { id: ids.a, email: `${ids.a}@test.local`, handle: `a${ids.a.slice(0, 8)}` },
      { id: ids.b, email: `${ids.b}@test.local` },
      { id: ids.s, email: `${ids.s}@test.local`, suspendedAt: new Date() },
    ]);
  });
  afterAll(async () => {
    await db.delete(users).where(inArray(users.id, Object.values(ids)));
    await db.$client.end();
  });

  it("refuses signed-out users, bad bodies and unknown competitions", async () => {
    expect((await h.submit(ctx(undefined), "sumo", post({ code: "1" }))).status).toBe(401);
    expect((await h.submit(ctx(ids.a), "nope", post({ code: "1" }))).status).toBe(404);
    expect((await h.submit(ctx(ids.a), "sumo", post({ code: "1" }, "text/plain"))).status).toBe(
      415,
    );
    expect((await h.submit(ctx(ids.a), "sumo", post("{"))).status).toBe(400);
    // The client may not send its own robot, world or time.
    const extra = await h.submit(ctx(ids.a), "sumo", post({ code: "1", timeMs: 1, world: {} }));
    expect(extra.status).toBe(400);
    const broken = await h.submit(ctx(ids.a), "sumo", post({ code: "broken" }));
    expect(broken.status).toBe(422);
    expect((await broken.json()).error).toContain("expected ';'");
  });

  it("records an accepted run, keeps only a faster one, and never a failed one", async () => {
    const first = await (await h.submit(ctx(ids.a), "sumo", post({ code: "9000" }))).json();
    expect(first).toMatchObject({ accepted: true, timeMs: 9000, best: 9000 });
    const slower = await (await h.submit(ctx(ids.a), "sumo", post({ code: "12000" }))).json();
    expect(slower).toMatchObject({ accepted: true, timeMs: 12000, best: 9000 });
    const faster = await (await h.submit(ctx(ids.a), "sumo", post({ code: "7000" }))).json();
    expect(faster.best).toBe(7000);
    const failed = await (await h.submit(ctx(ids.a), "sumo", post({ code: "fail" }))).json();
    expect(failed.accepted).toBe(false);
    expect(failed.results[0].reason).toBe("stayed inside");
    await h.submit(ctx(ids.b), "sumo", post({ code: "8000" }));
    await h.submit(ctx(ids.s), "sumo", post({ code: "100" }));

    const b = await board(ids.b);
    const mine = b.entries.filter((e) => [7000, 8000].includes(e.timeMs));
    expect(mine.map((e) => e.timeMs)).toEqual([7000, 8000]);
    expect(mine[0]!.name).toBe(`@a${ids.a.slice(0, 8)}`);
    expect(mine[1]).toMatchObject({ name: "Learner", you: true });
    // A suspended account is not ranked, and no email ever shows.
    expect(b.entries.some((e) => e.timeMs === 100)).toBe(false);
    expect(JSON.stringify(b)).not.toContain("@test.local");
  });

  it("limits runs per user per minute", async () => {
    const c = ctx(ids.b, 1);
    expect((await h.submit(c, "sumo", post({ code: "9999" }))).status).toBe(200);
    expect((await h.submit(c, "sumo", post({ code: "9999" }))).status).toBe(429);
  });

  it.skipIf(!process.env.COMPILER_URL)(
    "the server re-runs the real sumo starter and ranks its push-out time",
    async () => {
      const [{ grade }, { prepareWorld, worldSandbox }] = await Promise.all([
        import("@iotsprout/grader"),
        import("@iotsprout/grader/world"),
      ]);
      await prepareWorld();
      const c: h.Ctx = {
        ...serverRunner,
        // Node cannot load the TypeScript thread entry outside the Next bundle, so grade in
        // process here; e2e/competitions.spec.ts covers the worker thread.
        grade: async (p, hex, cp) => grade(p, hex, cp, { sandbox: worldSandbox }),
        db,
        userId: ids.a,
        runs: createRateLimiter({ limit: 5, windowMs: 60_000 }),
      };
      const project = OFFICIAL.sumo.project();
      const res = await (await h.submit(c, "sumo", post({ code: project.code }))).json();
      expect(res.accepted, JSON.stringify(res.results)).toBe(true);
      expect(res.timeMs).toBeGreaterThan(3000);
      // A sketch that never moves loses: it is pushed out itself.
      const idle = await (
        await h.submit(c, "sumo", post({ code: "void setup(){}\nvoid loop(){}\n" }))
      ).json();
      expect(idle.accepted).toBe(false);
    },
  );
});
