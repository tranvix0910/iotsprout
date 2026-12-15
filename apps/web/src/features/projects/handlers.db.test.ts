/**
 * Project routes against a real PostgreSQL (DATABASE_URL, migrated with `pnpm db:migrate`).
 * Skipped when DATABASE_URL is unset; the `database` CI job runs them.
 */
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db";
import { users } from "@/db/schema";
import { emptyProject } from "../canvas/store";
import { createRateLimiter } from "../auth/rateLimit";
import * as h from "./handlers";

const url = process.env.DATABASE_URL;
const ids = { alice: crypto.randomUUID(), bob: crypto.randomUUID() };
let db: Db;

const ctx = (userId: string | undefined, limit = 1000): h.Ctx => ({
  db,
  userId,
  writes: createRateLimiter({ limit, windowMs: 60_000 }),
});
const json = (body: unknown) =>
  new Request("http://test/api/projects", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const project = (code = "void setup(){}\nvoid loop(){}\n") => ({ ...emptyProject(), code });

async function make(userId: string, name = "Blink") {
  const res = await h.create(ctx(userId), json({ name, data: project() }));
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string };
}

describe.skipIf(!url)("project routes (database)", () => {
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

  it("saves, lists, renames, loads and deletes the owner's projects", async () => {
    const { id } = await make(ids.alice, "Blink");
    let list = (await (await h.list(ctx(ids.alice))).json()).projects as {
      id: string;
      name: string;
    }[];
    expect(list.map((p) => p.name)).toContain("Blink");

    const renamed = await h.update(ctx(ids.alice), id, json({ name: "Blink fast" }));
    expect(renamed.status).toBe(200);
    expect((await renamed.json()).name).toBe("Blink fast");

    const code = "// edited\nvoid setup(){}\nvoid loop(){}\n";
    expect((await h.update(ctx(ids.alice), id, json({ data: project(code) }))).status).toBe(200);
    const loaded = await (await h.read(ctx(ids.alice), id)).json();
    expect(loaded).toMatchObject({ name: "Blink fast", owned: true, isPublic: false });
    expect(loaded.data.code).toBe(code);

    expect((await h.remove(ctx(ids.alice), id)).status).toBe(204);
    expect((await h.read(ctx(ids.alice), id)).status).toBe(404);
    list = (await (await h.list(ctx(ids.alice))).json()).projects;
    expect(list.some((p) => p.id === id)).toBe(false);
  });

  it("never lets another user, or a signed-out visitor, read, change or delete a private project", async () => {
    const { id } = await make(ids.alice, "Secret");
    for (const viewer of [ids.bob, undefined]) {
      const res = await h.read(ctx(viewer), id);
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain("Secret");
    }
    expect((await h.update(ctx(ids.bob), id, json({ name: "Mine now" }))).status).toBe(404);
    expect((await h.update(ctx(ids.bob), id, json({ isPublic: true }))).status).toBe(404);
    expect((await h.update(ctx(ids.bob), id, json({ data: project("// x") }))).status).toBe(404);
    expect((await h.remove(ctx(ids.bob), id)).status).toBe(404);
    expect((await h.fork(ctx(ids.bob), id, json({}))).status).toBe(404);
    expect((await h.update(ctx(undefined), id, json({ name: "x" }))).status).toBe(401);
    expect((await h.remove(ctx(undefined), id)).status).toBe(401);
    const bobs = (await (await h.list(ctx(ids.bob))).json()).projects as { id: string }[];
    expect(bobs.some((p) => p.id === id)).toBe(false);

    const still = await (await h.read(ctx(ids.alice), id)).json();
    expect(still).toMatchObject({ name: "Secret", isPublic: false });
    expect(still.data.code).toBe(project().code);
  });

  it("shares a public project read-only and forks it into the viewer's account", async () => {
    const { id } = await make(ids.alice, "Traffic light");
    expect((await h.update(ctx(ids.alice), id, json({ isPublic: true }))).status).toBe(200);

    for (const viewer of [ids.bob, undefined]) {
      const res = await h.read(ctx(viewer), id);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ name: "Traffic light", owned: false });
    }
    // Public means readable, not writable.
    expect((await h.update(ctx(ids.bob), id, json({ name: "x" }))).status).toBe(404);
    expect((await h.remove(ctx(ids.bob), id)).status).toBe(404);
    expect((await h.fork(ctx(undefined), id, json({}))).status).toBe(401);

    const forked = await h.fork(ctx(ids.bob), id, json({}));
    expect(forked.status).toBe(201);
    const copy = await forked.json();
    expect(copy).toMatchObject({
      name: "Traffic light (fork)",
      owned: true,
      isPublic: false,
      forkedFrom: id,
    });
    expect((await h.update(ctx(ids.bob), copy.id, json({ name: "Bob's light" }))).status).toBe(200);
    expect((await (await h.read(ctx(ids.alice), id)).json()).name).toBe("Traffic light");
    // Alice made hers private again: Bob's copy stays his, hers is hidden from him.
    await h.update(ctx(ids.alice), id, json({ isPublic: false }));
    expect((await h.read(ctx(ids.bob), id)).status).toBe(404);
    expect((await h.read(ctx(ids.bob), copy.id)).status).toBe(200);
  });

  it("rejects bodies that are not valid projects", async () => {
    const bad = [
      { name: "x", data: { ...project(), board: "esp32" } },
      {
        name: "x",
        data: { ...project(), parts: [{ id: "a", type: "flux-capacitor", x: 0, y: 0 }] },
      },
      {
        name: "x",
        data: {
          ...project(),
          wires: [{ id: "w", from: { part: "uno", pin: "13" }, to: { part: "ghost", pin: "A" } }],
        },
      },
      { name: "", data: project() },
      { name: "x" },
      { name: "x", data: project(), ownerId: ids.bob },
    ];
    for (const body of bad) {
      const res = await h.create(ctx(ids.alice), json(body));
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await res.json()).issues.length).toBeGreaterThan(0);
    }
    const notJson = new Request("http://test", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "{}",
    });
    expect((await h.create(ctx(ids.alice), notJson)).status).toBe(415);
    const huge = json({ name: "x", data: project("x".repeat(600 * 1024)) });
    expect((await h.create(ctx(ids.alice), huge)).status).toBe(413);
    expect((await h.read(ctx(ids.alice), "not-a-uuid")).status).toBe(404);
  });

  it("rate-limits writes per user", async () => {
    const c = ctx(ids.alice, 2);
    const body = () => json({ name: "Spam", data: project() });
    expect((await h.create(c, body())).status).toBe(201);
    expect((await h.create(c, body())).status).toBe(201);
    expect((await h.create(c, body())).status).toBe(429);
    expect((await h.list(c)).status).toBe(200);
  });
});

describe("project routes without a database", () => {
  it("answer 503 and touch nothing", async () => {
    const c: h.Ctx = {
      db: undefined,
      userId: "u",
      writes: createRateLimiter({ limit: 1, windowMs: 1 }),
    };
    expect((await h.list(c)).status).toBe(503);
    expect((await h.read(c, crypto.randomUUID())).status).toBe(503);
    expect((await h.create(c, json({}))).status).toBe(503);
  });
});
