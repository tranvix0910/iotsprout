import { and, desc, eq, ilike, inArray, isNotNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "@/db";
import {
  auditLog,
  progress,
  projects,
  reports,
  sessions,
  users,
  type ReportReason,
  type Role,
} from "@/db/schema";
import { isBootstrapAdmin } from "../auth/roles";
import { logAction } from "./audit";

/** `%` and `_` are wildcards in LIKE; a search for them should find them literally. */
export const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export interface UserListItem {
  id: string;
  name: string | null;
  email: string | null;
  handle: string | null;
  role: Role;
  suspendedAt: Date | null;
  createdAt: Date;
}

const listed = {
  id: users.id,
  name: users.name,
  email: users.email,
  handle: users.handle,
  role: users.role,
  suspendedAt: users.suspendedAt,
  createdAt: users.createdAt,
};

/** Newest first; `q` matches email, name or handle anywhere, case-insensitively. */
export function searchUsers(db: Db, q: string, limit = 50): Promise<UserListItem[]> {
  const term = q.trim();
  const p = `%${likeEscape(term)}%`;
  return db
    .select(listed)
    .from(users)
    .where(
      term ? or(ilike(users.email, p), ilike(users.name, p), ilike(users.handle, p)) : undefined,
    )
    .orderBy(desc(users.createdAt), users.id)
    .limit(limit);
}

export interface UserDetail extends UserListItem {
  projects: { id: string; name: string; isPublic: boolean; updatedAt: Date }[];
  /** Lesson progress grouped by course slug. */
  courses: { course: string; started: number; completed: number }[];
}

export async function userDetail(db: Db, id: string): Promise<UserDetail | undefined> {
  const [u] = await db.select(listed).from(users).where(eq(users.id, id));
  if (!u) return undefined;
  const [ps, rows] = await Promise.all([
    db
      .select({
        id: projects.id,
        name: projects.name,
        isPublic: projects.isPublic,
        updatedAt: projects.updatedAt,
      })
      .from(projects)
      .where(eq(projects.ownerId, id))
      .orderBy(desc(projects.updatedAt)),
    db
      .select({ lessonId: progress.lessonId, status: progress.status })
      .from(progress)
      .where(eq(progress.userId, id)),
  ]);
  const byCourse = new Map<string, { started: number; completed: number }>();
  for (const r of rows) {
    const course = r.lessonId.split("/")[0]!;
    const c = byCourse.get(course) ?? { started: 0, completed: 0 };
    if (r.status === "completed") c.completed++;
    else c.started++;
    byCourse.set(course, c);
  }
  return {
    ...u,
    projects: ps,
    courses: [...byCourse].sort().map(([course, c]) => ({ course, ...c })),
  };
}

export type AdminResult = { ok: true } | { ok: false; status: number; error: string };
const fail = (status: number, error: string): AdminResult => ({ ok: false, status, error });

export async function setRole(
  db: Db,
  actorId: string,
  userId: string,
  role: Role,
  reason: string,
): Promise<AdminResult> {
  if (userId === actorId) return fail(400, "You cannot change your own role.");
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({ role: users.role, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    if (!before) return fail(404, "No such user.");
    if (isBootstrapAdmin(before.email))
      return fail(400, "That admin is listed in ADMIN_EMAILS; remove them there first.");
    if (before.role === role) return { ok: true };
    await tx.update(users).set({ role }).where(eq(users.id, userId));
    await logAction(tx, {
      actorId,
      action: "user.role",
      targetUserId: userId,
      reason,
      details: { from: before.role, to: role },
    });
    return { ok: true };
  });
}

/**
 * Suspending ends every session of the user at once; the sign-in callback refuses new ones,
 * and public projects and the profile of a suspended user are hidden wherever they are read.
 */
export async function setSuspended(
  db: Db,
  actorId: string,
  userId: string,
  suspended: boolean,
  reason: string,
): Promise<AdminResult> {
  if (userId === actorId) return fail(400, "You cannot suspend yourself.");
  return db.transaction(async (tx) => {
    const [u] = await tx
      .select({ suspendedAt: users.suspendedAt, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    if (!u) return fail(404, "No such user.");
    if (suspended && isBootstrapAdmin(u.email))
      return fail(400, "That admin is listed in ADMIN_EMAILS; remove them there first.");
    if (!!u.suspendedAt === suspended) return { ok: true };
    await tx
      .update(users)
      .set({ suspendedAt: suspended ? new Date() : null })
      .where(eq(users.id, userId));
    if (suspended) await tx.delete(sessions).where(eq(sessions.userId, userId));
    await logAction(tx, {
      actorId,
      action: suspended ? "user.suspend" : "user.unsuspend",
      targetUserId: userId,
      reason,
    });
    return { ok: true };
  });
}

export interface ReportItem {
  id: string;
  reason: ReportReason;
  note: string;
  status: "open" | "dismissed" | "actioned";
  createdAt: Date;
  reporter: { id: string; email: string | null };
  /** What was reported: a project (with its owner) or a profile. */
  project: { id: string; name: string; isPublic: boolean } | null;
  profile: { handle: string | null } | null;
  owner: { id: string; email: string | null; suspended: boolean };
}

const reporter = alias(users, "reporter");
const owner = alias(users, "owner");

/** Open reports, oldest first, so the queue is worked in order. */
export async function listReports(db: Db, status: "open" | "closed" = "open") {
  const rows = await db
    .select({
      r: reports,
      reporterEmail: reporter.email,
      project: { id: projects.id, name: projects.name, isPublic: projects.isPublic },
      owner: {
        id: owner.id,
        email: owner.email,
        handle: owner.handle,
        suspendedAt: owner.suspendedAt,
      },
    })
    .from(reports)
    .innerJoin(reporter, eq(reporter.id, reports.reporterId))
    .leftJoin(projects, eq(projects.id, reports.projectId))
    .innerJoin(owner, eq(owner.id, sql`coalesce(${projects.ownerId}, ${reports.profileUserId})`))
    .where(
      status === "open"
        ? eq(reports.status, "open")
        : inArray(reports.status, ["dismissed", "actioned"]),
    )
    .orderBy(status === "open" ? reports.createdAt : desc(reports.createdAt))
    .limit(200);
  return rows.map((x): ReportItem => ({
    id: x.r.id,
    reason: x.r.reason,
    note: x.r.note,
    status: x.r.status,
    createdAt: x.r.createdAt,
    reporter: { id: x.r.reporterId, email: x.reporterEmail },
    project: x.r.projectId && x.project ? x.project : null,
    profile: x.r.profileUserId ? { handle: x.owner.handle } : null,
    owner: { id: x.owner.id, email: x.owner.email, suspended: !!x.owner.suspendedAt },
  }));
}

export type ReportAction = "dismiss" | "unpublish" | "delete" | "suspend";

/**
 * Applies a moderation action to an open report and closes it, together with every other open
 * report about the same project or profile. Everything is one transaction with its audit row.
 */
export async function actOnReport(
  db: Db,
  actorId: string,
  reportId: string,
  action: ReportAction,
  reason: string,
): Promise<AdminResult> {
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(reports).where(eq(reports.id, reportId)).for("update");
    if (!r) return fail(404, "No such report.");
    if (r.status !== "open") return fail(409, "That report was already handled.");
    let ownerId = r.profileUserId;
    if (r.projectId) {
      const [p] = await tx
        .select({ ownerId: projects.ownerId })
        .from(projects)
        .where(eq(projects.id, r.projectId));
      ownerId = p?.ownerId ?? null;
    }
    if (!ownerId) return fail(404, "The reported content no longer exists.");
    if (action === "delete" && !r.projectId)
      return fail(
        400,
        "Profiles cannot be deleted from a report; unpublish it or suspend the owner.",
      );
    if (action === "suspend") {
      if (ownerId === actorId) return fail(400, "You cannot suspend yourself.");
      const [o] = await tx.select({ email: users.email }).from(users).where(eq(users.id, ownerId));
      if (isBootstrapAdmin(o?.email))
        return fail(400, "That admin is listed in ADMIN_EMAILS; remove them there first.");
    }

    const sameTarget = r.projectId
      ? eq(reports.projectId, r.projectId)
      : eq(reports.profileUserId, ownerId);
    const target = r.projectId ? `project:${r.projectId}` : `report:${r.id}`;
    const close = (status: "dismissed" | "actioned", where = eq(reports.id, r.id)) =>
      tx
        .update(reports)
        .set({ status, resolvedAt: new Date() })
        .where(and(where, eq(reports.status, "open")));

    if (action === "dismiss") await close("dismissed");
    else {
      // Closed before a delete, whose cascade would remove these reports with the project.
      await close("actioned", sameTarget);
      if (action === "unpublish") {
        if (r.projectId)
          await tx.update(projects).set({ isPublic: false }).where(eq(projects.id, r.projectId));
        else await tx.update(users).set({ profilePublic: false }).where(eq(users.id, ownerId));
      } else if (action === "delete") {
        await tx.delete(projects).where(eq(projects.id, r.projectId!));
      } else {
        await tx.update(users).set({ suspendedAt: new Date() }).where(eq(users.id, ownerId));
        await tx.delete(sessions).where(eq(sessions.userId, ownerId));
      }
    }
    await logAction(tx, {
      actorId,
      action: `report.${action}`,
      targetUserId: ownerId,
      target,
      reason,
      details: { report: r.id, reportReason: r.reason, kind: r.projectId ? "project" : "profile" },
    });
    return { ok: true };
  });
}

const actor = alias(users, "actor");
const targetUser = alias(users, "target_user");

/** Newest first. Read-only: nothing in the app updates or deletes audit rows. */
export function listAudit(db: Db, limit = 200) {
  return db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      reason: auditLog.reason,
      target: auditLog.target,
      details: auditLog.details,
      createdAt: auditLog.createdAt,
      actorEmail: actor.email,
      targetEmail: targetUser.email,
    })
    .from(auditLog)
    .leftJoin(actor, eq(actor.id, auditLog.actorId))
    .leftJoin(targetUser, eq(targetUser.id, auditLog.targetUserId))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(limit);
}

/** Ids of suspended users, as a subquery for hiding their public content. */
export const suspendedIds = (db: Pick<Db, "select">) =>
  db.select({ id: users.id }).from(users).where(isNotNull(users.suspendedAt));
