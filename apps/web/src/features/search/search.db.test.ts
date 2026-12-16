/**
 * Public project search on a database of its own with 10k public projects (skipped without
 * DATABASE_URL).
 */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { projects, users } from "@/db/schema";
import { emptyProject } from "../canvas/store";
import { DB_URL, isolatedDb } from "../platform/testing";
import { search } from "./handlers";
import { searchPublicProjects } from "./search";

describe.skipIf(!DB_URL)("project search (database)", () => {
  let db: Db;
  let drop: () => Promise<void>;
  beforeAll(async () => {
    ({ db, drop } = await isolatedDb(DB_URL!));
    await db.insert(users).values([
      { id: "pub", email: "pub@t", handle: "maker", profilePublic: true },
      { id: "anon", email: "anon@t" },
      { id: "banned", email: "banned@t", suspendedAt: new Date() },
    ]);
    const data = JSON.stringify(emptyProject());
    await db.execute(sql`
      insert into projects (owner_id, name, data, is_public)
      select case when g % 2 = 0 then 'pub' else 'anon' end,
             (array['Servo sweep', 'Button counter', 'LCD clock', 'Traffic light'])[1 + g % 4] || ' ' || g,
             ${data}::jsonb, true
      from generate_series(1, 10000) g`);
    await db.insert(projects).values([
      { ownerId: "pub", name: "Secret servo plan", data: emptyProject(), isPublic: false },
      { ownerId: "banned", name: "Banned servo spam", data: emptyProject(), isPublic: true },
      { ownerId: "pub", name: "100% servo_test", data: emptyProject(), isPublic: true },
    ]);
    await db.execute(sql`analyze`);
  }, 120_000);
  afterAll(() => drop());

  it("finds public projects, never private ones or a suspended owner's", async () => {
    const r = await searchPublicProjects(db, "servo", 1000);
    expect(r).toHaveLength(1000); // the limit; 2500 match
    expect(r.every((x) => x.kind === "project" && /servo/i.test(x.title))).toBe(true);
    expect(r.some((x) => /Secret|Banned/.test(x.title))).toBe(false);
    expect(await searchPublicProjects(db, "secret plan")).toEqual([]);
    expect(await searchPublicProjects(db, "banned")).toEqual([]);
  });

  it("needs every word, ignores punctuation and credits only public profiles", async () => {
    const both = await searchPublicProjects(db, "traffic 12", 50);
    expect(both.every((x) => x.title.startsWith("Traffic light") && x.title.includes("12"))).toBe(
      true,
    );
    // Punctuation is not part of a word, so "%" cannot act as a LIKE wildcard.
    const pct = (await searchPublicProjects(db, "100% servo", 50)).map((x) => x.title);
    expect(pct).toContain("100% servo_test");
    expect(pct.every((t) => t.includes("100") && /servo/i.test(t))).toBe(true);
    // LCD clocks belong to the public profile, traffic lights to an owner without one.
    const by = async (q: string) =>
      new Set((await searchPublicProjects(db, q, 50)).map((x) => x.summary));
    expect([...(await by("lcd"))]).toEqual(["Shared by @maker"]);
    expect([...(await by("traffic"))]).toEqual(["A shared project"]);
  });

  it("is fast with 10k public projects, site results first", async () => {
    await search(db, "servo");
    const t = performance.now();
    const r = await search(db, "servo");
    expect(performance.now() - t).toBeLessThan(300);
    expect(r[0]!.kind).not.toBe("project");
    expect(r.filter((x) => x.kind === "project")).toHaveLength(10);
  });
});
