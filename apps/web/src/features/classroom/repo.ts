import type { Project } from "@iotsprout/circuit";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import {
  assignmentSubmissions,
  assignments,
  classes,
  classMembers,
  progress,
  projects,
  quizScores,
  submissions,
  users,
} from "@/db/schema";
import { codeExpiry, newJoinCode, normalizeCode } from "./code";
import { assignmentState, type AssignmentState } from "./status";

// Every teacher query names the teacher in its WHERE clause (classes.teacher_id), and every
// learner query names the learner, so there is no path that loads a class and checks later.

export interface ClassSummary {
  id: string;
  name: string;
  joinCode: string;
  codeExpiresAt: Date;
  archivedAt: Date | null;
  createdAt: Date;
  members: number;
}

const classCols = {
  id: classes.id,
  name: classes.name,
  joinCode: classes.joinCode,
  codeExpiresAt: classes.codeExpiresAt,
  archivedAt: classes.archivedAt,
  createdAt: classes.createdAt,
};

export function teacherClasses(db: Db, teacherId: string): Promise<ClassSummary[]> {
  return db
    .select({
      ...classCols,
      members:
        sql<number>`(select count(*) from ${classMembers} where ${classMembers.classId} = ${classes.id})`.mapWith(
          Number,
        ),
    })
    .from(classes)
    .where(eq(classes.teacherId, teacherId))
    .orderBy(desc(classes.createdAt));
}

/** The teacher's own class, or undefined (also for someone else's class). */
export async function ownClass(db: Db, teacherId: string, classId: string) {
  const [c] = await db
    .select(classCols)
    .from(classes)
    .where(and(eq(classes.id, classId), eq(classes.teacherId, teacherId)));
  return c;
}

/** Inserts with a fresh code, retrying on the (rare) unique-code collision. */
export async function createClass(db: Db, teacherId: string, name: string) {
  for (let i = 0; ; i++) {
    try {
      const [c] = await db
        .insert(classes)
        .values({ teacherId, name, joinCode: newJoinCode(), codeExpiresAt: codeExpiry() })
        .returning(classCols);
      return c!;
    } catch (e) {
      if (i >= 4 || (e as { cause?: { code?: string } }).cause?.code !== "23505") throw e;
    }
  }
}

export async function updateClass(
  db: Db,
  teacherId: string,
  classId: string,
  change: { name?: string; archived?: boolean; newCode?: boolean },
) {
  const set: Partial<typeof classes.$inferInsert> = {};
  if (change.name !== undefined) set.name = change.name;
  if (change.archived !== undefined) set.archivedAt = change.archived ? new Date() : null;
  if (change.newCode) {
    set.joinCode = newJoinCode();
    set.codeExpiresAt = codeExpiry();
  }
  const [c] = await db
    .update(classes)
    .set(set)
    .where(and(eq(classes.id, classId), eq(classes.teacherId, teacherId)))
    .returning(classCols);
  return c;
}

export async function members(db: Db, teacherId: string, classId: string) {
  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      joinedAt: classMembers.joinedAt,
    })
    .from(classMembers)
    .innerJoin(classes, eq(classes.id, classMembers.classId))
    .innerJoin(users, eq(users.id, classMembers.userId))
    .where(and(eq(classMembers.classId, classId), eq(classes.teacherId, teacherId)))
    .orderBy(asc(users.name), asc(users.email));
}

export async function removeMember(db: Db, teacherId: string, classId: string, userId: string) {
  const own = db
    .select({ id: classes.id })
    .from(classes)
    .where(and(eq(classes.id, classId), eq(classes.teacherId, teacherId)));
  const rows = await db
    .delete(classMembers)
    .where(
      and(
        eq(classMembers.classId, classId),
        eq(classMembers.userId, userId),
        inArray(classMembers.classId, own),
      ),
    )
    .returning({ userId: classMembers.userId });
  return rows.length > 0;
}

export type JoinResult =
  { ok: true; classId: string; name: string; already: boolean } | { ok: false; error: string };

/** Joins the signed-in learner to the class with that code, if the code is usable. */
export async function joinClass(
  db: Db,
  userId: string,
  raw: string,
  now = new Date(),
): Promise<JoinResult> {
  const code = normalizeCode(raw);
  const [c] = code ? await db.select().from(classes).where(eq(classes.joinCode, code)) : [];
  if (!c) return { ok: false, error: "No class has that code. Check it with your teacher." };
  if (c.archivedAt)
    return { ok: false, error: "That class is archived and no longer takes new members." };
  if (c.codeExpiresAt <= now)
    return { ok: false, error: "That join code has expired. Ask your teacher for a new one." };
  if (c.teacherId === userId) return { ok: false, error: "You teach this class." };
  const rows = await db
    .insert(classMembers)
    .values({ classId: c.id, userId })
    .onConflictDoNothing()
    .returning({ userId: classMembers.userId });
  return { ok: true, classId: c.id, name: c.name, already: rows.length === 0 };
}

/** The learner leaves a class they are in. */
export async function leaveClass(db: Db, userId: string, classId: string) {
  const rows = await db
    .delete(classMembers)
    .where(and(eq(classMembers.classId, classId), eq(classMembers.userId, userId)))
    .returning({ userId: classMembers.userId });
  return rows.length > 0;
}

// Assignments

export interface AssignmentRow {
  id: string;
  classId: string;
  title: string;
  kind: "lesson" | "project";
  lessonId: string | null;
  dueAt: Date | null;
  createdAt: Date;
}
const assignmentCols = {
  id: assignments.id,
  classId: assignments.classId,
  title: assignments.title,
  kind: assignments.kind,
  lessonId: assignments.lessonId,
  dueAt: assignments.dueAt,
  createdAt: assignments.createdAt,
};

export async function classAssignments(
  db: Db,
  teacherId: string,
  classId: string,
): Promise<AssignmentRow[]> {
  return db
    .select(assignmentCols)
    .from(assignments)
    .innerJoin(classes, eq(classes.id, assignments.classId))
    .where(and(eq(assignments.classId, classId), eq(classes.teacherId, teacherId)))
    .orderBy(asc(assignments.createdAt));
}

export async function createAssignment(
  db: Db,
  teacherId: string,
  classId: string,
  a: { title: string; dueAt: Date | null } & (
    { kind: "lesson"; lessonId: string } | { kind: "project"; starter: Project }
  ),
): Promise<AssignmentRow | undefined> {
  if (!(await ownClass(db, teacherId, classId))) return undefined;
  const [row] = await db
    .insert(assignments)
    .values({
      classId,
      title: a.title,
      kind: a.kind,
      lessonId: a.kind === "lesson" ? a.lessonId : null,
      starter: a.kind === "project" ? a.starter : null,
      dueAt: a.dueAt,
    })
    .returning(assignmentCols);
  return row;
}

export async function deleteAssignment(db: Db, teacherId: string, assignmentId: string) {
  const own = db.select({ id: classes.id }).from(classes).where(eq(classes.teacherId, teacherId));
  const rows = await db
    .delete(assignments)
    .where(and(eq(assignments.id, assignmentId), inArray(assignments.classId, own)))
    .returning({ id: assignments.id });
  return rows.length > 0;
}

/** An assignment in one of the learner's (not archived) classes. */
async function learnerAssignment(db: Db, userId: string, assignmentId: string) {
  const [a] = await db
    .select({ a: assignments })
    .from(assignments)
    .innerJoin(classes, eq(classes.id, assignments.classId))
    .innerJoin(
      classMembers,
      and(eq(classMembers.classId, classes.id), eq(classMembers.userId, userId)),
    )
    .where(and(eq(assignments.id, assignmentId), isNull(classes.archivedAt)));
  return a?.a;
}

export interface LearnerAssignment extends AssignmentRow {
  className: string;
  state: AssignmentState;
  submittedAt: Date | null;
  /** The learner's copy of the starting project, once started. */
  projectId: string | null;
}

/** The learner's assignments across their classes, soonest due first. */
export async function myAssignments(
  db: Db,
  userId: string,
  now = new Date(),
): Promise<LearnerAssignment[]> {
  const rows = await db
    .select({ ...assignmentCols, className: classes.name })
    .from(assignments)
    .innerJoin(classes, eq(classes.id, assignments.classId))
    .innerJoin(
      classMembers,
      and(eq(classMembers.classId, classes.id), eq(classMembers.userId, userId)),
    )
    .where(isNull(classes.archivedAt));
  if (!rows.length) return [];
  const w = await work(db, [userId], rows);
  return rows
    .map((a) => {
      const x = w.get(`${a.id}:${userId}`) ?? {
        started: false,
        submittedAt: null,
        projectId: null,
      };
      return {
        ...a,
        state: assignmentState(a, x, now),
        submittedAt: x.submittedAt,
        projectId: x.projectId,
      };
    })
    .sort(
      (a, b) =>
        (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity) ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    );
}

interface Work {
  started: boolean;
  submittedAt: Date | null;
  projectId: string | null;
  submissionId?: string;
}

/** Started and submitted state for each (assignment, learner) pair, keyed "a:u". */
async function work(
  db: Db,
  userIds: string[],
  as: Pick<AssignmentRow, "id" | "kind" | "lessonId">[],
): Promise<Map<string, Work>> {
  const out = new Map<string, Work>();
  if (!userIds.length || !as.length) return out;
  const lessonIds = [...new Set(as.flatMap((a) => (a.lessonId ? [a.lessonId] : [])))];
  const projectAs = as.filter((a) => a.kind === "project").map((a) => a.id);
  const [prog, subs, copies] = await Promise.all([
    lessonIds.length
      ? db
          .select({
            userId: progress.userId,
            lessonId: progress.lessonId,
            completedAt: progress.completedAt,
          })
          .from(progress)
          .where(and(inArray(progress.userId, userIds), inArray(progress.lessonId, lessonIds)))
      : [],
    projectAs.length
      ? db
          .select({
            id: assignmentSubmissions.id,
            assignmentId: assignmentSubmissions.assignmentId,
            userId: assignmentSubmissions.userId,
            submittedAt: assignmentSubmissions.submittedAt,
          })
          .from(assignmentSubmissions)
          .where(
            and(
              inArray(assignmentSubmissions.userId, userIds),
              inArray(assignmentSubmissions.assignmentId, projectAs),
            ),
          )
      : [],
    projectAs.length
      ? db
          .select({
            id: projects.id,
            ownerId: projects.ownerId,
            assignmentId: projects.assignmentId,
          })
          .from(projects)
          .where(and(inArray(projects.ownerId, userIds), inArray(projects.assignmentId, projectAs)))
      : [],
  ]);
  const p = new Map(prog.map((r) => [`${r.lessonId}:${r.userId}`, r]));
  for (const a of as)
    for (const u of userIds) {
      if (a.kind !== "lesson") continue;
      const r = p.get(`${a.lessonId}:${u}`);
      out.set(`${a.id}:${u}`, {
        started: !!r,
        submittedAt: r?.completedAt ?? null,
        projectId: null,
      });
    }
  for (const c of copies)
    out.set(`${c.assignmentId}:${c.ownerId}`, {
      started: true,
      submittedAt: null,
      projectId: c.id,
    });
  for (const s of subs) {
    const k = `${s.assignmentId}:${s.userId}`;
    out.set(k, {
      started: true,
      submittedAt: s.submittedAt,
      projectId: out.get(k)?.projectId ?? null,
      submissionId: s.id,
    });
  }
  return out;
}

/**
 * Starts a project assignment: copies the starting project into the learner's projects
 * (once; later calls return the same copy).
 */
export async function startAssignment(db: Db, userId: string, assignmentId: string) {
  const a = await learnerAssignment(db, userId, assignmentId);
  if (!a || a.kind !== "project" || !a.starter) return undefined;
  const [existing] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.ownerId, userId), eq(projects.assignmentId, a.id)));
  if (existing) return existing.id;
  const [p] = await db
    .insert(projects)
    .values({ ownerId: userId, name: a.title.slice(0, 100), data: a.starter, assignmentId: a.id })
    .returning({ id: projects.id });
  return p!.id;
}

export type SubmitResult =
  { ok: true; submittedAt: Date; late: boolean } | { ok: false; status: number; error: string };

/** Submits (or resubmits) a snapshot of one of the learner's own projects. */
export async function submitAssignment(
  db: Db,
  userId: string,
  assignmentId: string,
  projectId: string,
  now = new Date(),
): Promise<SubmitResult> {
  const a = await learnerAssignment(db, userId, assignmentId);
  if (!a) return { ok: false, status: 404, error: "No such assignment." };
  if (a.kind !== "project")
    return {
      ok: false,
      status: 400,
      error: "Lesson assignments are handed in by finishing the lesson.",
    };
  const [p] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.ownerId, userId)));
  if (!p) return { ok: false, status: 404, error: "Project not found." };
  await db
    .insert(assignmentSubmissions)
    .values({ assignmentId, userId, projectId: p.id, name: p.name, data: p.data, submittedAt: now })
    .onConflictDoUpdate({
      target: [assignmentSubmissions.assignmentId, assignmentSubmissions.userId],
      set: { projectId: p.id, name: p.name, data: p.data, submittedAt: now },
    });
  return { ok: true, submittedAt: now, late: !!a.dueAt && now > a.dueAt };
}

// Results

export interface LearnerResult {
  id: string;
  name: string | null;
  email: string | null;
  /** Lessons of the assigned lessons' courses... per lesson id: steps done and status. */
  lessons: Record<string, { steps: number; completed: boolean }>;
  quizzes: Record<string, { score: number; total: number }>;
  /** Latest attempt per "lessonId#checkpointId". */
  checkpoints: Record<string, { passed: boolean; reason: string; at: Date }>;
  assignments: Record<
    string,
    { state: AssignmentState; submittedAt: Date | null; submissionId: string | null }
  >;
}

export interface ClassResults {
  class: NonNullable<Awaited<ReturnType<typeof ownClass>>>;
  assignments: AssignmentRow[];
  learners: LearnerResult[];
}

/** The first failing rule's reason, or the first reason, from a stored grader result. */
export function graderReason(result: unknown): string {
  const rs = (result as { results?: { passed?: boolean; reason?: string }[] } | null)?.results;
  if (!Array.isArray(rs)) return "";
  const r = rs.find((x) => x && x.passed === false) ?? rs[0];
  return typeof r?.reason === "string" ? r.reason : "";
}

/** Everything the teacher's results page and CSV show, for the teacher's own class only. */
export async function classResults(
  db: Db,
  teacherId: string,
  classId: string,
  now = new Date(),
): Promise<ClassResults | undefined> {
  const c = await ownClass(db, teacherId, classId);
  if (!c) return undefined;
  const [ms, as] = await Promise.all([
    members(db, teacherId, classId),
    classAssignments(db, teacherId, classId),
  ]);
  const ids = ms.map((m) => m.id);
  const learners: LearnerResult[] = ms.map((m) => ({
    id: m.id,
    name: m.name,
    email: m.email,
    lessons: {},
    quizzes: {},
    checkpoints: {},
    assignments: {},
  }));
  if (!ids.length) return { class: c, assignments: as, learners };
  const by = new Map(learners.map((l) => [l.id, l]));
  const [prog, quiz, cps, w] = await Promise.all([
    db.select().from(progress).where(inArray(progress.userId, ids)),
    db.select().from(quizScores).where(inArray(quizScores.userId, ids)),
    db
      .selectDistinctOn([submissions.userId, submissions.lessonId, submissions.checkpointId], {
        userId: submissions.userId,
        lessonId: submissions.lessonId,
        checkpointId: submissions.checkpointId,
        passed: submissions.passed,
        result: submissions.result,
        createdAt: submissions.createdAt,
      })
      .from(submissions)
      .where(inArray(submissions.userId, ids))
      .orderBy(
        submissions.userId,
        submissions.lessonId,
        submissions.checkpointId,
        desc(submissions.createdAt),
      ),
    work(db, ids, as),
  ]);
  for (const p of prog)
    by.get(p.userId)!.lessons[p.lessonId] = {
      steps: p.steps.length,
      completed: p.status === "completed",
    };
  for (const q of quiz) by.get(q.userId)!.quizzes[q.lessonId] = { score: q.score, total: q.total };
  for (const s of cps)
    by.get(s.userId)!.checkpoints[`${s.lessonId}#${s.checkpointId}`] = {
      passed: s.passed,
      reason: graderReason(s.result),
      at: s.createdAt,
    };
  for (const l of learners)
    for (const a of as) {
      const x = w.get(`${a.id}:${l.id}`) ?? { started: false, submittedAt: null, projectId: null };
      l.assignments[a.id] = {
        state: assignmentState(a, x, now),
        submittedAt: x.submittedAt,
        submissionId: x.submissionId ?? null,
      };
    }
  return { class: c, assignments: as, learners };
}

/** A submitted project, for the teacher of the class it was submitted to. */
export async function submissionForTeacher(db: Db, teacherId: string, submissionId: string) {
  const [s] = await db
    .select({
      id: assignmentSubmissions.id,
      name: assignmentSubmissions.name,
      data: assignmentSubmissions.data,
      submittedAt: assignmentSubmissions.submittedAt,
      assignment: assignments.title,
      learner: users.name,
      learnerEmail: users.email,
    })
    .from(assignmentSubmissions)
    .innerJoin(assignments, eq(assignments.id, assignmentSubmissions.assignmentId))
    .innerJoin(classes, eq(classes.id, assignments.classId))
    .innerJoin(users, eq(users.id, assignmentSubmissions.userId))
    // Still a member: a learner removed from the class takes their work out of the teacher's view.
    .innerJoin(
      classMembers,
      and(
        eq(classMembers.classId, classes.id),
        eq(classMembers.userId, assignmentSubmissions.userId),
      ),
    )
    .where(and(eq(assignmentSubmissions.id, submissionId), eq(classes.teacherId, teacherId)));
  return s as (typeof s & { data: Project }) | undefined;
}

/** Classes the learner is in (for their dashboard). */
export function myClasses(db: Db, userId: string) {
  return db
    .select({
      id: classes.id,
      name: classes.name,
      archivedAt: classes.archivedAt,
      teacher: users.name,
    })
    .from(classMembers)
    .innerJoin(classes, eq(classes.id, classMembers.classId))
    .innerJoin(users, eq(users.id, classes.teacherId))
    .where(eq(classMembers.userId, userId))
    .orderBy(asc(classes.name));
}
