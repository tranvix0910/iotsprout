/**
 * Certificate routes. Validation runs without a database; issuing needs DATABASE_URL
 * (migrated) and skips otherwise, like the progress route tests.
 */
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db";
import { users } from "@/db/schema";
import { createRateLimiter } from "../auth/rateLimit";
import { saveProgress } from "../lessons/repo";
import { CertName, getMine, issue, lookup, type CertCtx } from "./handlers";

const courses = new Map([
  [
    "c",
    [
      { id: "c/one", slug: "one", steps: 2 },
      { id: "c/two", slug: "two", steps: 1 },
    ],
  ],
]);
const ctx = (db: Db | undefined, userId: string | undefined, userName?: string): CertCtx => ({
  db,
  userId,
  userName,
  writes: createRateLimiter({ limit: 1000, windowMs: 60_000 }),
  courses,
});
const post = (body: unknown, type = "application/json") =>
  new Request("http://test/api/certificates", {
    method: "POST",
    headers: { "content-type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("certificate names", () => {
  it("collapses spaces and rejects empty, long and markup names", () => {
    expect(CertName.parse("  Ada   Lovelace ")).toBe("Ada Lovelace");
    expect(CertName.parse("Nguyễn Văn A")).toBe("Nguyễn Văn A");
    for (const bad of ["", "   ", "x".repeat(81), "<script>", "a\u0000b"])
      expect(CertName.safeParse(bad).success).toBe(false);
  });
});

describe("certificate routes without a database", () => {
  const fakeDb = {} as Db;
  it("needs accounts and a signed-in user", async () => {
    expect((await issue(ctx(undefined, "u"), post({ course: "c" }))).status).toBe(503);
    expect((await issue(ctx(fakeDb, undefined), post({ course: "c" }))).status).toBe(401);
    expect((await getMine(ctx(fakeDb, undefined), new URL("http://t/?course=c"))).status).toBe(401);
  });

  it("rejects bad requests before touching the database", async () => {
    const c = ctx(fakeDb, "u");
    expect((await issue(c, post({ course: "c" }, "text/plain"))).status).toBe(415);
    expect((await issue(c, post("{nope"))).status).toBe(400);
    expect((await issue(c, post({ course: "c", extra: 1 }))).status).toBe(400);
    expect((await issue(c, post({ course: "c", name: "<b>" }))).status).toBe(400);
    expect((await issue(c, post({ course: "nope" }))).status).toBe(404);
    expect((await getMine(c, new URL("http://t/?course=nope"))).status).toBe(404);
  });

  it("finds nothing for a malformed id or without a database", async () => {
    expect(await lookup(undefined, crypto.randomUUID())).toBeUndefined();
    expect(await lookup(fakeDb, "../etc/passwd")).toBeUndefined();
  });
});

const url = process.env.DATABASE_URL;
describe.skipIf(!url)("certificate routes (database)", () => {
  const ids = { done: crypto.randomUUID(), partial: crypto.randomUUID() };
  let db: Db;
  beforeAll(async () => {
    db = createDb(url!);
    await db.insert(users).values([
      { id: ids.done, email: `${ids.done}@test.local`, name: "Ada Lovelace" },
      { id: ids.partial, email: `${ids.partial}@test.local` },
    ]);
    await saveProgress(db, ids.done, "c/one", { steps: [1, 2], current: 2 }, 2);
    await saveProgress(db, ids.done, "c/two", { steps: [1], current: 1 }, 1);
    await saveProgress(db, ids.partial, "c/one", { steps: [1, 2], current: 2 }, 2);
  });
  afterAll(async () => {
    await db.delete(users).where(inArray(users.id, [ids.done, ids.partial]));
    await db.$client.end();
  });

  it("refuses a course that is not finished", async () => {
    const res = await issue(ctx(db, ids.partial), post({ course: "c", name: "B" }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("1 lesson is not done");
  });

  it("issues once, with a unique id, and the public lookup verifies it", async () => {
    const c = ctx(db, ids.done, "Ada Lovelace");
    expect(await (await getMine(c, new URL("http://t/?course=c"))).json()).toEqual({
      certificate: null,
    });
    const res = await issue(c, post({ course: "c" }));
    expect(res.status).toBe(201);
    const { certificate } = await res.json();
    expect(certificate).toMatchObject({ course: "c", name: "Ada Lovelace" });
    expect(certificate.id).toMatch(/^[0-9a-f-]{36}$/);

    // Asking again keeps the first certificate, id and name.
    const again = await (await issue(c, post({ course: "c", name: "Someone Else" }))).json();
    expect(again.certificate).toEqual(certificate);
    expect((await (await getMine(c, new URL("http://t/?course=c"))).json()).certificate).toEqual(
      certificate,
    );

    expect((await lookup(db, certificate.id))?.name).toBe("Ada Lovelace");
    expect((await lookup(db, certificate.id.toUpperCase()))?.id).toBe(certificate.id);
    expect(await lookup(db, crypto.randomUUID())).toBeUndefined();
  });
});
