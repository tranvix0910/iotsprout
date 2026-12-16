/** Public profiles against PostgreSQL (skipped without DATABASE_URL). */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db";
import { certificates, progress, projects, users } from "@/db/schema";
import { emptyProject } from "../canvas/store";
import { loadCatalog } from "../lessons/catalog";
import { DB_URL, people } from "../platform/testing";
import { publicProfile } from "./profile";

let db: Db;
const who = people(() => db);
const courses = loadCatalog();

describe.skipIf(!DB_URL)("public profiles (database)", () => {
  beforeAll(() => {
    db = createDb(DB_URL!);
  });
  afterAll(async () => {
    await who.cleanup();
    await db.$client.end();
  });

  it("is missing while private or suspended, and shows only enabled sections", async () => {
    const u = await who.add("learner", {
      name: "Ada Lovelace",
      image: "https://avatars.example/ada.png",
    });
    const handle = `ada-${u.id.slice(0, 6)}`;
    await db.update(users).set({ handle }).where(eq(users.id, u.id));
    // Off by default.
    expect(await publicProfile(db, handle, courses)).toBeUndefined();

    await db.update(users).set({ profilePublic: true }).where(eq(users.id, u.id));
    const lessons = courses[0]!.lessons;
    await db
      .insert(progress)
      .values(lessons.map((l) => ({ userId: u.id, lessonId: l.id, status: "completed" as const })));
    await db.insert(projects).values([
      { ownerId: u.id, name: "Shared", data: emptyProject(), isPublic: true },
      { ownerId: u.id, name: "Secret", data: emptyProject(), isPublic: false },
    ]);

    const [cert] = await db
      .insert(certificates)
      .values({ userId: u.id, courseSlug: courses[0]!.course.slug, name: "Ada Lovelace" })
      .returning();
    const p = await publicProfile(db, handle, courses);
    expect(p).toMatchObject({ handle, name: "Ada Lovelace", initials: "AL", image: null });
    expect(p!.courses).toEqual([
      { slug: courses[0]!.course.slug, title: courses[0]!.course.title, certificate: cert!.id },
    ]);
    expect(p!.projects!.map((x) => x.name)).toEqual(["Shared"]);
    expect(JSON.stringify(p)).not.toContain(u.email!);
    expect(JSON.stringify(p)).not.toContain(u.id);

    await db
      .update(users)
      .set({ profileShowCourses: false, profileShowProjects: false, avatar: "picture" })
      .where(eq(users.id, u.id));
    const hidden = await publicProfile(db, handle, courses);
    expect(hidden).not.toHaveProperty("courses");
    expect(hidden).not.toHaveProperty("projects");
    expect(hidden!.image).toBe("https://avatars.example/ada.png");

    await db.update(users).set({ suspendedAt: new Date() }).where(eq(users.id, u.id));
    expect(await publicProfile(db, handle, courses)).toBeUndefined();
    expect(await publicProfile(db, "../etc", courses)).toBeUndefined();
  });

  it("counts a course only when every lesson is completed", async () => {
    const u = await who.add();
    const handle = `half-${u.id.slice(0, 6)}`;
    await db.update(users).set({ handle, profilePublic: true }).where(eq(users.id, u.id));
    await db
      .insert(progress)
      .values({ userId: u.id, lessonId: courses[0]!.lessons[0]!.id, status: "completed" });
    expect((await publicProfile(db, handle, courses))!.courses).toEqual([]);
  });
});
