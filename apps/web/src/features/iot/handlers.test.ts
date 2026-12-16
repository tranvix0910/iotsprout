/**
 * Dashboard routes. Validation runs without a database; saving needs DATABASE_URL (migrated)
 * and is skipped otherwise, like the project route tests.
 */
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db";
import { users } from "@/db/schema";
import { createRateLimiter } from "../auth/rateLimit";
import { STARTER_WIDGETS } from "./dashboard";
import { readDashboard, writeDashboard, type DashboardCtx } from "./handlers";

const ctx = (db: Db | undefined, userId: string | undefined, limit = 1000): DashboardCtx => ({
  db,
  userId,
  writes: createRateLimiter({ limit, windowMs: 60_000 }),
});
const put = (body: unknown, type = "application/json") =>
  new Request("http://test/api/dashboard", {
    method: "PUT",
    headers: { "content-type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const text = { id: "t", kind: "text", title: "Pump", topic: "garden/pump" };

describe("dashboard routes without a database", () => {
  const fakeDb = {} as Db;
  it("says when the dashboard cannot be saved", async () => {
    expect(await (await readDashboard(ctx(undefined, "u"))).json()).toEqual({ signedIn: false });
    expect(await (await readDashboard(ctx(fakeDb, undefined))).json()).toEqual({
      signedIn: false,
    });
    expect((await writeDashboard(ctx(undefined, "u"), put({ widgets: [] }))).status).toBe(503);
    expect((await writeDashboard(ctx(fakeDb, undefined), put({ widgets: [] }))).status).toBe(401);
  });

  it("rejects bad bodies before touching the database", async () => {
    const c = ctx(fakeDb, "u");
    expect((await writeDashboard(c, put({ widgets: [] }, "text/plain"))).status).toBe(415);
    expect((await writeDashboard(c, put("{nope"))).status).toBe(400);
    expect((await writeDashboard(c, put({ widgets: [{ ...text, topic: "#" }] }))).status).toBe(400);
    const big = put({ widgets: [{ ...text, title: "x".repeat(40_000) }] });
    expect((await writeDashboard(c, big)).status).toBe(413);
    const limited = ctx(fakeDb, "u", 1);
    limited.writes.hit("u");
    expect((await writeDashboard(limited, put({ widgets: [] }))).status).toBe(429);
  });
});

const url = process.env.DATABASE_URL;
const ids = { alice: crypto.randomUUID(), bob: crypto.randomUUID() };
let db: Db;

describe.skipIf(!url)("dashboard routes (database)", () => {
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

  it("starts empty (null), saves, overwrites, and keeps each user's own", async () => {
    expect(await (await readDashboard(ctx(db, ids.alice))).json()).toEqual({
      signedIn: true,
      widgets: null,
    });
    expect(
      (await writeDashboard(ctx(db, ids.alice), put({ widgets: STARTER_WIDGETS }))).status,
    ).toBe(200);
    expect((await writeDashboard(ctx(db, ids.bob), put({ widgets: [text] }))).status).toBe(200);
    expect((await writeDashboard(ctx(db, ids.alice), put({ widgets: [text] }))).status).toBe(200);
    const a = (await (await readDashboard(ctx(db, ids.alice))).json()) as { widgets: unknown[] };
    expect(a.widgets).toEqual([text]);
    expect((await writeDashboard(ctx(db, ids.bob), put({ widgets: [] }))).status).toBe(200);
    const b = (await (await readDashboard(ctx(db, ids.bob))).json()) as { widgets: unknown[] };
    expect(b.widgets).toEqual([]);
  });
});
