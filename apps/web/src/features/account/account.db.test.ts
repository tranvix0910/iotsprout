/**
 * Settings, data export and account deletion against PostgreSQL, checked table by table
 * (skipped without DATABASE_URL).
 */
import { eq, or, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db";
import * as schema from "@/db/schema";
import { logAction } from "../admin/audit";
import { emptyProject } from "../canvas/store";
import {
  createClass,
  joinClass,
  startAssignment,
  submitAssignment,
  createAssignment,
} from "../classroom/repo";
import { DB_URL, limiter, people, request } from "../platform/testing";
import * as h from "./handlers";

let db: Db;
const who = people(() => db);
type U = Awaited<ReturnType<typeof who.add>>;
const ctx = (user: U | null) => ({ db, user, writes: limiter() });
const BLINK = "arduino-basics/01-blink";

/** Gives `u` a row in every table that can hold their data, with `other` around them. */
async function seed(u: U, other: U) {
  const project = { name: "Mine", data: emptyProject() };
  const [own] = await db
    .insert(schema.projects)
    .values({ ownerId: u.id, ...project, isPublic: true })
    .returning();
  const [theirs] = await db
    .insert(schema.projects)
    .values({ ownerId: other.id, name: "Theirs", data: emptyProject(), isPublic: true })
    .returning();
  await db.insert(schema.accounts).values({
    userId: u.id,
    type: "oauth",
    provider: "github",
    providerAccountId: `gh-${u.id}`,
    access_token: "secret-token",
  });
  await db
    .insert(schema.sessions)
    .values({ sessionToken: `tok-${u.id}`, userId: u.id, expires: new Date(Date.now() + 1e8) });
  await db
    .insert(schema.verificationTokens)
    .values({ identifier: u.email!, token: `vt-${u.id}`, expires: new Date(Date.now() + 1e6) });
  await db
    .insert(schema.progress)
    .values({ userId: u.id, lessonId: BLINK, status: "started", steps: [1] });
  await db.insert(schema.submissions).values({
    userId: u.id,
    lessonId: BLINK,
    checkpointId: "wired",
    passed: true,
    data: emptyProject(),
  });
  await db
    .insert(schema.certificates)
    .values({ userId: u.id, courseSlug: "arduino-basics", name: "Me" });
  // A class u teaches (other is in it) and a class other teaches (u is in it).
  const mine = await createClass(db, u.id, "U's class");
  await joinClass(db, other.id, mine.joinCode);
  const theirsClass = await createClass(db, other.id, "Other's class");
  await joinClass(db, u.id, theirsClass.joinCode);
  const a = await createAssignment(db, other.id, theirsClass.id, {
    kind: "project",
    title: "Build",
    starter: emptyProject(),
    dueAt: null,
  });
  const copy = await startAssignment(db, u.id, a!.id);
  await submitAssignment(db, u.id, a!.id, copy!);
  await db.insert(schema.dashboards).values({ userId: u.id, widgets: [{ kind: "text" }] });
  await db.insert(schema.competitionRuns).values({
    userId: u.id,
    competition: "sumo",
    timeMs: 1234,
    code: "void loop(){}",
    codeHash: "h",
  });
  await db
    .insert(schema.reports)
    .values({ reporterId: u.id, projectId: theirs!.id, reason: "spam" });
  await db
    .insert(schema.reports)
    .values({ reporterId: other.id, projectId: own!.id, reason: "other", note: "about u" });
  await db
    .insert(schema.reports)
    .values({ reporterId: other.id, profileUserId: u.id, reason: "other" });
  await logAction(db, {
    actorId: other.id,
    action: "user.role",
    targetUserId: u.id,
    reason: "promoted",
  });
  await logAction(db, {
    actorId: u.id,
    action: "user.suspend",
    targetUserId: other.id,
    reason: "u acted",
  });
  return { own: own!, theirs: theirs!, mine, theirsClass, assignment: a! };
}

describe.skipIf(!DB_URL)("account (database)", () => {
  beforeAll(() => {
    db = createDb(DB_URL!);
  });
  afterAll(async () => {
    await who.cleanup();
    await db.$client.end();
  });

  it("saves settings: handle rules, uniqueness and public needs a handle", async () => {
    const u = await who.add();
    const v = await who.add();
    const patch = (user: U, body: object) => h.patchMySettings(ctx(user), request(body, "PATCH"));
    expect((await patch(u, { profilePublic: true })).status).toBe(400);
    expect((await patch(u, { handle: "admin" })).status).toBe(400);
    const handle = `h${u.id.slice(0, 8)}`;
    const ok = await patch(u, {
      handle: handle.toUpperCase(),
      name: "Ada",
      profilePublic: true,
      emailNews: true,
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({
      handle,
      name: "Ada",
      profilePublic: true,
      emailNews: true,
      avatar: "initials",
    });
    const taken = await (await patch(v, { handle })).json();
    expect(taken.error).toMatch(/taken/);
    expect((await patch(u, { handle: null })).status).toBe(400); // still public
    expect((await patch(u, { extra: 1 })).status).toBe(400);
    expect((await h.getMySettings(ctx(null))).status).toBe(401);
  });

  it("exports everything about the user and nothing about anyone else", async () => {
    const u = await who.add("learner", { name: "Exporter" });
    const other = await who.add("learner", { name: "Someone Else" });
    const s = await seed(u, other);
    const res = await h.getExport(ctx(u));
    expect(res.headers.get("content-disposition")).toMatch(/attachment; filename="iotsprout-data-/);
    const text = await res.text();
    const data = JSON.parse(text);

    expect(data.user).toMatchObject({ id: u.id, email: u.email, name: "Exporter" });
    expect(data.signInMethods).toEqual([
      { provider: "github", providerAccountId: `gh-${u.id}`, type: "oauth" },
    ]);
    expect(data.sessions).toHaveLength(1);
    expect(data.projects.map((p: { name: string }) => p.name).sort()).toEqual(["Build", "Mine"]);
    expect(data.progress).toHaveLength(1);
    expect(data.checkpointSubmissions).toHaveLength(1);
    expect(data.certificates).toHaveLength(1);
    expect(data.classesYouTeach.map((c: { id: string }) => c.id)).toEqual([s.mine.id]);
    expect(data.classMemberships).toEqual([
      expect.objectContaining({ classId: s.theirsClass.id, className: "Other's class" }),
    ]);
    expect(data.assignmentSubmissions).toHaveLength(1);
    expect(data.reportsYouSent).toHaveLength(1);
    expect(data.competitionRuns).toEqual([
      expect.objectContaining({ competition: "sumo", timeMs: 1234 }),
    ]);
    expect(data.deviceDashboard).toMatchObject({ widgets: [{ kind: "text" }] });
    expect(data.auditLogAboutYou.map((a: { action: string }) => a.action).sort()).toEqual([
      "user.role",
      "user.suspend",
    ]);

    // Nothing about the other user: no id, email, name, their project or their report note.
    for (const leak of [other.id, other.email!, "Someone Else", "Theirs", "about u"])
      expect(text).not.toContain(leak);
    // Secrets stay out.
    for (const secret of ["secret-token", `tok-${u.id}`, `vt-${u.id}`])
      expect(text).not.toContain(secret);
  });

  it("deletes the account from every table and anonymises the audit log", async () => {
    const u = await who.add();
    const other = await who.add();
    const s = await seed(u, other);
    const del = (body: object) => h.deleteMe(ctx(u), request(body, "DELETE"));
    expect((await del({ confirm: "wrong@test.local" })).status).toBe(400);
    expect((await del({ confirm: u.email!.toUpperCase() })).status).toBe(204);

    const t = schema;
    const counts = {
      users: await db.select().from(t.users).where(eq(t.users.id, u.id)),
      accounts: await db.select().from(t.accounts).where(eq(t.accounts.userId, u.id)),
      sessions: await db.select().from(t.sessions).where(eq(t.sessions.userId, u.id)),
      verificationTokens: await db
        .select()
        .from(t.verificationTokens)
        .where(eq(t.verificationTokens.identifier, u.email!)),
      projects: await db.select().from(t.projects).where(eq(t.projects.ownerId, u.id)),
      progress: await db.select().from(t.progress).where(eq(t.progress.userId, u.id)),
      submissions: await db.select().from(t.submissions).where(eq(t.submissions.userId, u.id)),
      certificates: await db.select().from(t.certificates).where(eq(t.certificates.userId, u.id)),
      classes: await db.select().from(t.classes).where(eq(t.classes.teacherId, u.id)),
      dashboards: await db.select().from(t.dashboards).where(eq(t.dashboards.userId, u.id)),
      competitionRuns: await db
        .select()
        .from(t.competitionRuns)
        .where(eq(t.competitionRuns.userId, u.id)),
      classMembers: await db.select().from(t.classMembers).where(eq(t.classMembers.userId, u.id)),
      assignmentSubmissions: await db
        .select()
        .from(t.assignmentSubmissions)
        .where(eq(t.assignmentSubmissions.userId, u.id)),
      reports: await db
        .select()
        .from(t.reports)
        .where(
          or(
            eq(t.reports.reporterId, u.id),
            eq(t.reports.profileUserId, u.id),
            eq(t.reports.projectId, s.own.id),
          ),
        ),
      audit: await db
        .select()
        .from(t.auditLog)
        .where(or(eq(t.auditLog.actorId, u.id), eq(t.auditLog.targetUserId, u.id))),
    };
    for (const [table, rows] of Object.entries(counts)) expect([table, rows]).toEqual([table, []]);

    // Audit rows are kept, without the user.
    const kept = await db
      .select()
      .from(t.auditLog)
      .where(or(eq(t.auditLog.actorId, other.id), eq(t.auditLog.targetUserId, other.id)));
    expect(kept.map((k) => [k.reason, k.actorId, k.targetUserId]).sort()).toEqual(
      [
        ["promoted", other.id, null],
        ["u acted", null, other.id],
      ].sort(),
    );
    expect(JSON.stringify(kept)).not.toContain(u.id);

    // The other user's data is untouched.
    expect(await db.select().from(t.projects).where(eq(t.projects.id, s.theirs.id))).toHaveLength(
      1,
    );
    expect(
      await db.select().from(t.classes).where(eq(t.classes.id, s.theirsClass.id)),
    ).toHaveLength(1);
    expect(
      await db.select().from(t.assignments).where(eq(t.assignments.id, s.assignment.id)),
    ).toHaveLength(1);
  });

  it("every table with a user column is covered by the deletion test", async () => {
    // A new table holding user data must be added to the test above.
    const r = await db.execute(sql`
      select distinct table_name from information_schema.columns
      where table_schema = 'public'
        and (column_name in ('user_id', 'owner_id', 'teacher_id', 'reporter_id', 'actor_id',
                             'target_user_id', 'profile_user_id', 'identifier') or table_name = 'users')
      order by 1`);
    expect(r.rows.map((x) => (x as { table_name: string }).table_name)).toEqual([
      "accounts",
      "assignment_submissions",
      "audit_log",
      "certificates",
      "class_members",
      "classes",
      "competition_runs",
      "dashboards",
      "progress",
      "projects",
      "reports",
      "sessions",
      "submissions",
      "users",
      "verification_tokens",
    ]);
  });
});
