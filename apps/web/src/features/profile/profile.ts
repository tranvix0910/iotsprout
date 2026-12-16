import { and, desc, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { certificates, progress, projects, users } from "@/db/schema";
import type { CourseEntry } from "../lessons/catalog";

/** 3–30 characters: lowercase letters, digits and single dashes, starting with a letter. */
export const HANDLE = /^[a-z](?:[a-z0-9]|-(?=[a-z0-9])){2,29}$/;
/** Paths and words that must not become someone's handle. */
export const RESERVED_HANDLES = new Set([
  "admin",
  "administrator",
  "api",
  "classes",
  "courses",
  "help",
  "iotsprout",
  "me",
  "moderator",
  "playground",
  "projects",
  "search",
  "settings",
  "signin",
  "staff",
  "support",
  "teach",
  "teacher",
]);

export const validHandle = (h: string) => HANDLE.test(h) && !RESERVED_HANDLES.has(h);

export interface PublicProfile {
  handle: string;
  name: string | null;
  /** The provider picture, only when the learner chose to show it. */
  image: string | null;
  initials: string;
  memberSince: Date;
  /** Only present when the learner shows the section. */
  /** Completed courses; `certificate` is the id of its certificate page, when issued. */
  courses?: { slug: string; title: string; certificate: string | null }[];
  projects?: { id: string; name: string; updatedAt: Date }[];
}

export const initialsOf = (name: string | null | undefined, fallback: string) =>
  (name ?? fallback)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

/**
 * The profile as anyone may see it, or undefined when it is off, the account is suspended or
 * there is no such handle (all three look the same, so a private profile cannot be probed).
 * Sections the learner hid are not loaded at all.
 */
export async function publicProfile(
  db: Db,
  handle: string,
  courses: CourseEntry[],
): Promise<PublicProfile | undefined> {
  if (!HANDLE.test(handle)) return undefined;
  const [u] = await db
    .select()
    .from(users)
    .where(and(eq(users.handle, handle), eq(users.profilePublic, true), isNull(users.suspendedAt)));
  if (!u) return undefined;
  const p: PublicProfile = {
    handle,
    name: u.name,
    image: u.avatar === "picture" ? u.image : null,
    initials: initialsOf(u.name, handle),
    memberSince: u.createdAt,
  };
  if (u.profileShowCourses) {
    const done = new Set(
      (
        await db
          .select({ lessonId: progress.lessonId })
          .from(progress)
          .where(and(eq(progress.userId, u.id), eq(progress.status, "completed")))
      ).map((r) => r.lessonId),
    );
    const certs = new Map(
      (
        await db
          .select({ id: certificates.id, course: certificates.courseSlug })
          .from(certificates)
          .where(eq(certificates.userId, u.id))
      ).map((c) => [c.course, c.id]),
    );
    p.courses = courses
      .filter((c) => c.lessons.length > 0 && c.lessons.every((l) => done.has(l.id)))
      .map((c) => ({
        slug: c.course.slug,
        title: c.course.title,
        certificate: certs.get(c.course.slug) ?? null,
      }));
  }
  if (u.profileShowProjects)
    p.projects = await db
      .select({ id: projects.id, name: projects.name, updatedAt: projects.updatedAt })
      .from(projects)
      .where(and(eq(projects.ownerId, u.id), eq(projects.isPublic, true)))
      .orderBy(desc(projects.updatedAt))
      .limit(50);
  return p;
}

/** Whether /u/<handle> has a profile anyone may see (the proxy answers 404 otherwise). */
export async function profileVisible(db: Db, handle: string): Promise<boolean> {
  if (!HANDLE.test(handle)) return false;
  const [u] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.handle, handle), eq(users.profilePublic, true), isNull(users.suspendedAt)));
  return !!u;
}
