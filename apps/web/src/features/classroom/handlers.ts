import { z } from "zod";
import type { RateLimiter } from "../auth/rateLimit";
import { LessonId } from "../lessons/progress";
import { allow, err, readJson, TEACHERS, UUID, type Ctx } from "../platform/http";
import { StoredProject } from "../projects/validate";
import { toCsv } from "./csv";
import {
  classAssignments,
  classResults,
  createAssignment,
  createClass,
  deleteAssignment,
  joinClass,
  leaveClass,
  members,
  myAssignments,
  myClasses,
  ownClass,
  removeMember,
  startAssignment,
  submissionForTeacher,
  submitAssignment,
  teacherClasses,
  updateClass,
} from "./repo";
import { STATE_LABEL } from "./status";

export interface ClassCtx extends Ctx {
  /** Lesson ids → step counts, from the course content. */
  lessons: Map<string, number>;
  /** Lesson ids → titles, for the CSV header. */
  lessonTitles?: Map<string, string>;
  writes: RateLimiter;
}

const ClassName = z.string().trim().min(1, "Give the class a name.").max(80);
export const CreateClassBody = z.strictObject({ name: ClassName });
export const UpdateClassBody = z
  .strictObject({ name: ClassName, archived: z.boolean(), newCode: z.literal(true) })
  .partial()
  .refine((b) => Object.keys(b).length > 0, "Nothing to update.");
export const JoinBody = z.strictObject({ code: z.string().max(40) });
export const AssignmentBody = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("lesson"),
    title: z.string().trim().max(100).optional(),
    lessonId: LessonId,
    dueAt: z.iso.datetime({ offset: true }).nullish(),
  }),
  z.strictObject({
    kind: z.literal("project"),
    title: z.string().trim().min(1, "Give the assignment a title.").max(100),
    starter: StoredProject,
    dueAt: z.iso.datetime({ offset: true }).nullish(),
  }),
]);
export const SubmitBody = z.strictObject({ projectId: z.string().regex(UUID) });

// A class the teacher does not own and one that does not exist get the same answer.
const noClass = () => err(404, "Class not found.");

function teacher(ctx: ClassCtx, write = false) {
  const g = allow(ctx, TEACHERS);
  if (g instanceof Response) return g;
  if (write && !ctx.writes.hit(g.user.id))
    return err(429, "Too many changes at once. Wait a minute.");
  return g;
}

function learner(ctx: ClassCtx, write = false) {
  const g = allow(ctx);
  if (g instanceof Response) return g;
  if (write && !ctx.writes.hit(g.user.id))
    return err(429, "Too many changes at once. Wait a minute.");
  return g;
}

export async function listClasses(ctx: ClassCtx) {
  const g = teacher(ctx);
  if (g instanceof Response) return g;
  return Response.json({ classes: await teacherClasses(g.db, g.user.id) });
}

export async function postClass(ctx: ClassCtx, request: Request) {
  const g = teacher(ctx, true);
  if (g instanceof Response) return g;
  const body = await readJson(request, CreateClassBody);
  if (body instanceof Response) return body;
  return Response.json(await createClass(g.db, g.user.id, body.name), { status: 201 });
}

export async function getClass(ctx: ClassCtx, id: string) {
  const g = teacher(ctx);
  if (g instanceof Response) return g;
  if (!UUID.test(id)) return noClass();
  const c = await ownClass(g.db, g.user.id, id);
  if (!c) return noClass();
  const [ms, as] = await Promise.all([
    members(g.db, g.user.id, id),
    classAssignments(g.db, g.user.id, id),
  ]);
  return Response.json({ ...c, members: ms, assignments: as });
}

export async function patchClass(ctx: ClassCtx, id: string, request: Request) {
  const g = teacher(ctx, true);
  if (g instanceof Response) return g;
  if (!UUID.test(id)) return noClass();
  const body = await readJson(request, UpdateClassBody);
  if (body instanceof Response) return body;
  const c = await updateClass(g.db, g.user.id, id, body);
  return c ? Response.json(c) : noClass();
}

export async function deleteMember(ctx: ClassCtx, id: string, userId: string) {
  const g = teacher(ctx, true);
  if (g instanceof Response) return g;
  if (!UUID.test(id)) return noClass();
  return (await removeMember(g.db, g.user.id, id, userId.slice(0, 100)))
    ? new Response(null, { status: 204 })
    : err(404, "That learner is not in this class.");
}

export async function postAssignment(ctx: ClassCtx, id: string, request: Request) {
  const g = teacher(ctx, true);
  if (g instanceof Response) return g;
  if (!UUID.test(id)) return noClass();
  const body = await readJson(request, AssignmentBody, 512 * 1024);
  if (body instanceof Response) return body;
  const dueAt = body.dueAt ? new Date(body.dueAt) : null;
  if (body.kind === "lesson") {
    const title = ctx.lessonTitles?.get(body.lessonId);
    if (!ctx.lessons.has(body.lessonId)) return err(404, "No such lesson.");
    const a = await createAssignment(g.db, g.user.id, id, {
      kind: "lesson",
      lessonId: body.lessonId,
      title: body.title || title || body.lessonId,
      dueAt,
    });
    return a ? Response.json(a, { status: 201 }) : noClass();
  }
  const a = await createAssignment(g.db, g.user.id, id, {
    kind: "project",
    title: body.title,
    starter: body.starter,
    dueAt,
  });
  return a ? Response.json(a, { status: 201 }) : noClass();
}

export async function removeAssignment(ctx: ClassCtx, assignmentId: string) {
  const g = teacher(ctx, true);
  if (g instanceof Response) return g;
  if (!UUID.test(assignmentId)) return err(404, "No such assignment.");
  return (await deleteAssignment(g.db, g.user.id, assignmentId))
    ? new Response(null, { status: 204 })
    : err(404, "No such assignment.");
}

export async function getResults(ctx: ClassCtx, id: string) {
  const g = teacher(ctx);
  if (g instanceof Response) return g;
  if (!UUID.test(id)) return noClass();
  const r = await classResults(g.db, g.user.id, id);
  return r ? Response.json(r) : noClass();
}

/** The class results as CSV: one row per learner. */
export async function getResultsCsv(ctx: ClassCtx, id: string) {
  const g = teacher(ctx);
  if (g instanceof Response) return g;
  if (!UUID.test(id)) return noClass();
  const r = await classResults(g.db, g.user.id, id);
  if (!r) return noClass();
  const lessonIds = [...(ctx.lessonTitles?.keys() ?? ctx.lessons.keys())];
  const header = [
    "Name",
    "Email",
    ...r.assignments.flatMap((a) => [`${a.title}: status`, `${a.title}: submitted at`]),
    ...lessonIds.flatMap((l) => [`${l}: steps done`, `${l}: quiz`]),
    "Checkpoints passed",
    "Checkpoints failed",
  ];
  const rows = r.learners.map((l) => {
    const cps = Object.values(l.checkpoints);
    return [
      l.name ?? "",
      l.email ?? "",
      ...r.assignments.flatMap((a) => {
        const x = l.assignments[a.id]!;
        return [STATE_LABEL[x.state], x.submittedAt?.toISOString() ?? ""];
      }),
      ...lessonIds.flatMap((id) => {
        const p = l.lessons[id];
        const q = l.quizzes[id];
        return [
          p ? `${p.steps}/${ctx.lessons.get(id) ?? p.steps}` : "",
          q ? `${q.score}/${q.total}` : "",
        ];
      }),
      cps.filter((c) => c.passed).length,
      cps.filter((c) => !c.passed).length,
    ];
  });
  const slug =
    r.class.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "class";
  return new Response(toCsv([header, ...rows]), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${slug}-results.csv"`,
      "cache-control": "no-store",
    },
  });
}

export async function getSubmission(ctx: ClassCtx, submissionId: string) {
  const g = teacher(ctx);
  if (g instanceof Response) return g;
  if (!UUID.test(submissionId)) return err(404, "Submission not found.");
  const s = await submissionForTeacher(g.db, g.user.id, submissionId);
  return s ? Response.json(s) : err(404, "Submission not found.");
}

// Learner side

export async function postJoin(ctx: ClassCtx & { joins: RateLimiter }, request: Request) {
  const g = allow(ctx);
  if (g instanceof Response) return g;
  // Codes are guessable only by trying many; this keeps that slow.
  if (!ctx.joins.hit(g.user.id)) return err(429, "Too many tries. Wait a few minutes.");
  const body = await readJson(request, JoinBody, 1024);
  if (body instanceof Response) return body;
  const r = await joinClass(g.db, g.user.id, body.code);
  return r.ok ? Response.json(r) : err(400, r.error);
}

export async function postLeave(ctx: ClassCtx, id: string) {
  const g = learner(ctx, true);
  if (g instanceof Response) return g;
  if (!UUID.test(id)) return noClass();
  return (await leaveClass(g.db, g.user.id, id)) ? new Response(null, { status: 204 }) : noClass();
}

export async function getMine(ctx: ClassCtx) {
  const g = learner(ctx);
  if (g instanceof Response) return g;
  const [cls, as] = await Promise.all([myClasses(g.db, g.user.id), myAssignments(g.db, g.user.id)]);
  return Response.json({ classes: cls, assignments: as });
}

export async function postStart(ctx: ClassCtx, assignmentId: string) {
  const g = learner(ctx, true);
  if (g instanceof Response) return g;
  if (!UUID.test(assignmentId)) return err(404, "No such assignment.");
  const projectId = await startAssignment(g.db, g.user.id, assignmentId);
  return projectId ? Response.json({ projectId }) : err(404, "No such assignment.");
}

export async function postSubmit(ctx: ClassCtx, assignmentId: string, request: Request) {
  const g = learner(ctx, true);
  if (g instanceof Response) return g;
  if (!UUID.test(assignmentId)) return err(404, "No such assignment.");
  const body = await readJson(request, SubmitBody, 1024);
  if (body instanceof Response) return body;
  const r = await submitAssignment(g.db, g.user.id, assignmentId, body.projectId);
  return r.ok ? Response.json(r) : err(r.status, r.error);
}
