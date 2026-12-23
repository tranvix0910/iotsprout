import { eq, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import {
  accounts,
  assignmentSubmissions,
  auditLog,
  certificates,
  classes,
  classMembers,
  competitionRuns,
  dashboards,
  progress,
  projects,
  reports,
  sessions,
  submissions,
  users,
  verificationTokens,
} from "@/db/schema";
import { validHandle } from "../profile/profile";

export const SettingsBody = z
  .strictObject({
    handle: z
      .string()
      .trim()
      .toLowerCase()
      .refine(validHandle, "3 to 30 lowercase letters, digits or dashes, starting with a letter.")
      .nullable(),
    name: z.string().trim().max(60).nullable(),
    avatar: z.enum(["initials", "picture"]),
    profilePublic: z.boolean(),
    profileShowCourses: z.boolean(),
    profileShowProjects: z.boolean(),
    emailClassUpdates: z.boolean(),
    emailNews: z.boolean(),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, "Nothing to update.");
export type Settings = z.infer<typeof SettingsBody>;

export const settingsCols = {
  handle: users.handle,
  name: users.name,
  email: users.email,
  image: users.image,
  avatar: users.avatar,
  profilePublic: users.profilePublic,
  profileShowCourses: users.profileShowCourses,
  profileShowProjects: users.profileShowProjects,
  emailClassUpdates: users.emailClassUpdates,
  emailNews: users.emailNews,
};

export async function getSettings(db: Db, userId: string) {
  const [s] = await db.select(settingsCols).from(users).where(eq(users.id, userId));
  return s;
}

export type SaveResult =
  | { ok: true; settings: NonNullable<Awaited<ReturnType<typeof getSettings>>> }
  | { ok: false; error: string };

export async function saveSettings(db: Db, userId: string, s: Settings): Promise<SaveResult> {
  const set = { ...s, name: s.name === "" ? null : s.name };
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .update(users)
        .set(set)
        .where(eq(users.id, userId))
        .returning(settingsCols);
      // Checked after the update so a handle and visibility sent together work in any order.
      if (row?.profilePublic && !row.handle) throw new NeedsHandle();
      return { ok: true as const, settings: row! };
    });
  } catch (e) {
    if (e instanceof NeedsHandle)
      return { ok: false, error: "Choose a handle before making your profile public." };
    if ((e as { cause?: { code?: string } }).cause?.code === "23505")
      return { ok: false, error: "That handle is taken. Try another." };
    throw e;
  }
}

class NeedsHandle extends Error {}

/**
 * Everything stored about the user, and nothing about anyone else: other people appear only
 * as ids where one of the user's rows points at them (a class they joined is listed by id and
 * name, not its teacher or members). Auth secrets (OAuth tokens, session ids) are left out
 * on purpose; the export says which sign-in methods and how many sessions exist.
 */
export async function exportData(db: Db, userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) return undefined;
  const [
    linked,
    sessionRows,
    projectRows,
    progressRows,
    submissionRows,
    ownClasses,
    memberships,
    handedIn,
    reported,
    audit,
    dashboard,
    certs,
    runs,
  ] = await Promise.all([
    db
      .select({
        provider: accounts.provider,
        providerAccountId: accounts.providerAccountId,
        type: accounts.type,
      })
      .from(accounts)
      .where(eq(accounts.userId, userId)),
    db.select({ expires: sessions.expires }).from(sessions).where(eq(sessions.userId, userId)),
    db.select().from(projects).where(eq(projects.ownerId, userId)),
    db.select().from(progress).where(eq(progress.userId, userId)),
    db.select().from(submissions).where(eq(submissions.userId, userId)),
    db.select().from(classes).where(eq(classes.teacherId, userId)),
    db
      .select({
        classId: classMembers.classId,
        className: classes.name,
        joinedAt: classMembers.joinedAt,
      })
      .from(classMembers)
      .innerJoin(classes, eq(classes.id, classMembers.classId))
      .where(eq(classMembers.userId, userId)),
    db.select().from(assignmentSubmissions).where(eq(assignmentSubmissions.userId, userId)),
    db
      .select({
        id: reports.id,
        projectId: reports.projectId,
        reason: reports.reason,
        note: reports.note,
        status: reports.status,
        createdAt: reports.createdAt,
      })
      .from(reports)
      .where(eq(reports.reporterId, userId)),
    db
      .select({
        id: auditLog.id,
        action: auditLog.action,
        reason: auditLog.reason,
        target: auditLog.target,
        createdAt: auditLog.createdAt,
        byYou: sql<boolean>`${auditLog.actorId} is not distinct from ${userId}`,
      })
      .from(auditLog)
      .where(or(eq(auditLog.actorId, userId), eq(auditLog.targetUserId, userId))),
    db.select().from(dashboards).where(eq(dashboards.userId, userId)),
    db.select().from(certificates).where(eq(certificates.userId, userId)),
    db.select().from(competitionRuns).where(eq(competitionRuns.userId, userId)),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    user,
    signInMethods: linked,
    sessions: sessionRows,
    projects: projectRows,
    progress: progressRows,
    checkpointSubmissions: submissionRows,
    classesYouTeach: ownClasses,
    classMemberships: memberships,
    assignmentSubmissions: handedIn,
    reportsYouSent: reported,
    auditLogAboutYou: audit,
    deviceDashboard: dashboard[0] ?? null,
    certificates: certs,
    competitionRuns: runs,
  };
}

/**
 * Deletes the account. Foreign keys do the work: projects, progress (with quiz
 * scores), submissions, certificates, competition runs, the device dashboard, sessions, linked accounts, class memberships, the classes they teach (with their
 * assignments) and the reports they sent or that were about them are removed (ON DELETE
 * CASCADE); audit-log rows keep the action but lose the user (ON DELETE SET NULL).
 * Pending sign-in links for the address are removed by hand, since they have no key.
 */
export async function deleteAccount(db: Db, userId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [u] = await tx
      .delete(users)
      .where(eq(users.id, userId))
      .returning({ email: users.email });
    if (!u) return false;
    if (u.email)
      await tx.delete(verificationTokens).where(eq(verificationTokens.identifier, u.email));
    return true;
  });
}
