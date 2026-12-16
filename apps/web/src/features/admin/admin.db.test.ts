/** Admin routes, suspension and moderation against PostgreSQL (skipped without DATABASE_URL). */
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db";
import { auditLog, projects, reports, sessions, users } from "@/db/schema";
import { maySignIn } from "../auth/roles";
import { roleForSession } from "../platform/gate";
import { DB_URL, limiter, people, request } from "../platform/testing";
import * as projectRoutes from "../projects/handlers";
import { emptyProject } from "../canvas/store";
import * as h from "./handlers";
import { createReport } from "./report";
import { likeEscape } from "./repo";

let db: Db;
const who = people(() => db);
const ctx = (user: Awaited<ReturnType<typeof who.add>> | null) => ({ db, user });
const json = async (r: Response) => ({ status: r.status, body: await r.json() });

async function publicProject(ownerId: string, name = "Shared blink") {
  const [p] = await db
    .insert(projects)
    .values({ ownerId, name, data: emptyProject(), isPublic: true })
    .returning();
  return p!;
}

const audit = (targetUserId: string) =>
  db.select().from(auditLog).where(eq(auditLog.targetUserId, targetUserId));

describe.skipIf(!DB_URL)("admin (database)", () => {
  beforeAll(() => {
    db = createDb(DB_URL!);
  });
  afterAll(async () => {
    await who.cleanup();
    await db.$client.end();
  });

  it("lists and searches users; LIKE wildcards are literal", async () => {
    const admin = await who.add("admin");
    const ada = await who.add("learner", { name: "Ada 100%_done" });
    const r = await json(await h.getUsers(ctx(admin), new URL("http://t/?q=100%25_")));
    expect(r.status).toBe(200);
    expect(r.body.users.map((u: { id: string }) => u.id)).toEqual([ada.id]);
    expect(likeEscape("a%b_c\\")).toBe("a\\%b\\_c\\\\");
    const d = await json(await h.getUser(ctx(admin), ada.id));
    expect(d.body).toMatchObject({ id: ada.id, projects: [], courses: [] });
    expect((await h.getUser(ctx(admin), "nobody")).status).toBe(404);
  });

  it("changes roles with a reason, logged; not your own or a bootstrap admin's", async () => {
    const admin = await who.add("admin");
    const bob = await who.add();
    const change = (id: string, body: object) =>
      h.patchUser(ctx(admin), id, request(body, "PATCH"));
    expect((await change(bob.id, { role: "teacher" })).status).toBe(400); // no reason
    expect((await change(bob.id, { role: "teacher", reason: "runs a class" })).status).toBe(200);
    const [row] = await db.select().from(users).where(eq(users.id, bob.id));
    expect(row!.role).toBe("teacher");
    expect(await audit(bob.id)).toMatchObject([
      {
        actorId: admin.id,
        action: "user.role",
        reason: "runs a class",
        details: { from: "learner", to: "teacher" },
      },
    ]);
    expect((await change(admin.id, { role: "learner", reason: "oops" })).status).toBe(400);

    process.env.ADMIN_EMAILS = "pinned@test.local";
    const pinned = await who.add("admin", { email: "pinned@test.local" });
    expect((await change(pinned.id, { role: "learner", reason: "nope" })).status).toBe(400);
    expect((await change(pinned.id, { suspended: true, reason: "nope" })).status).toBe(400);
    delete process.env.ADMIN_EMAILS;
  });

  it("suspension ends sessions, blocks sign-in, hides public work and is logged", async () => {
    const admin = await who.add("admin");
    const eve = await who.add();
    const token = crypto.randomUUID();
    await db
      .insert(sessions)
      .values({ sessionToken: token, userId: eve.id, expires: new Date(Date.now() + 86_400_000) });
    expect(await roleForSession(db, token)).toBe("learner");
    const p = await publicProject(eve.id);
    await db
      .update(users)
      .set({ handle: `eve-${eve.id.slice(0, 8)}`, profilePublic: true })
      .where(eq(users.id, eve.id));

    const r = await h.patchUser(
      ctx(admin),
      eve.id,
      request({ suspended: true, reason: "spam" }, "PATCH"),
    );
    expect(r.status).toBe(200);
    expect(await db.select().from(sessions).where(eq(sessions.userId, eve.id))).toEqual([]);
    expect(await roleForSession(db, token)).toBeUndefined();
    expect(await maySignIn(db, { id: eve.id, email: eve.email })).toBe(false);
    expect(await maySignIn(db, { id: "x", email: "new@test.local" })).toBe(true);

    const pctx = { db, userId: undefined, writes: limiter() };
    expect((await projectRoutes.read(pctx, p.id)).status).toBe(404);
    // Unsuspended, the project is visible again.
    await h.patchUser(ctx(admin), eve.id, request({ suspended: false, reason: "appeal" }, "PATCH"));
    expect((await projectRoutes.read(pctx, p.id)).status).toBe(200);
    expect((await audit(eve.id)).map((a) => a.action).sort()).toEqual([
      "user.suspend",
      "user.unsuspend",
    ]);
  });

  it("report → queue → each action, closing duplicate reports, all audited", async () => {
    const admin = await who.add("admin");
    const owner = await who.add();
    const r1 = await who.add();
    const r2 = await who.add();
    const report = (user: typeof r1, body: object) =>
      createReport({ db, user, reports: limiter() }, request(body));

    // Unpublish: two reporters, one action closes both.
    const p = await publicProject(owner.id);
    const a = await json(await report(r1, { projectId: p.id, reason: "spam", note: "ads" }));
    expect(a.status).toBe(201);
    expect((await json(await report(r1, { projectId: p.id, reason: "spam" }))).body.duplicate).toBe(
      true,
    );
    expect((await report(r2, { projectId: p.id, reason: "offensive" })).status).toBe(201);
    expect((await report(owner, { projectId: p.id, reason: "spam" })).status).toBe(400);
    const queue = await json(await h.getReports(ctx(admin), new URL("http://t/")));
    const mine = queue.body.reports.filter(
      (x: { project: { id: string } | null }) => x.project?.id === p.id,
    );
    expect(mine).toHaveLength(2);
    const decide = (id: string, action: string, reason = "checked") =>
      h.decideReport(ctx(admin), id, request({ action, reason }));
    expect((await decide(a.body.id, "unpublish")).status).toBe(200);
    expect((await db.select().from(projects).where(eq(projects.id, p.id)))[0]!.isPublic).toBe(
      false,
    );
    const open = await db
      .select()
      .from(reports)
      .where(and(eq(reports.projectId, p.id), eq(reports.status, "open")));
    expect(open).toEqual([]);
    expect((await decide(a.body.id, "dismiss")).status).toBe(409);
    // A private project cannot be reported.
    expect((await report(r1, { projectId: p.id, reason: "spam" })).status).toBe(404);

    // Dismiss leaves the project alone.
    const q = await publicProject(owner.id, "Fine project");
    const b = await json(await report(r1, { projectId: q.id, reason: "other" }));
    expect((await decide(b.body.id, "dismiss")).status).toBe(200);
    expect((await db.select().from(projects).where(eq(projects.id, q.id)))[0]!.isPublic).toBe(true);

    // Delete removes the project; the audit row survives it.
    const c = await json(await report(r2, { projectId: q.id, reason: "copyright" }));
    expect((await decide(c.body.id, "delete")).status).toBe(200);
    expect(await db.select().from(projects).where(eq(projects.id, q.id))).toEqual([]);

    // Profile report, then suspend the owner.
    const handle = `own-${owner.id.slice(0, 8)}`;
    await db.update(users).set({ handle, profilePublic: true }).where(eq(users.id, owner.id));
    const d = await json(await report(r1, { handle, reason: "personal-info" }));
    expect(d.status).toBe(201);
    expect((await decide(d.body.id, "delete")).status).toBe(400); // profiles are not deleted
    expect((await decide(d.body.id, "suspend", "repeat offender")).status).toBe(200);
    expect((await db.select().from(users).where(eq(users.id, owner.id)))[0]!.suspendedAt).not.toBe(
      null,
    );
    expect((await report(r2, { handle, reason: "spam" })).status).toBe(404); // hidden now

    expect((await audit(owner.id)).map((x) => x.action).sort()).toEqual([
      "report.delete",
      "report.dismiss",
      "report.suspend",
      "report.unpublish",
    ]);
    const log = await json(await h.getAudit(ctx(admin)));
    expect(log.body.entries.some((e: { action: string }) => e.action === "report.suspend")).toBe(
      true,
    );
  });

  it("rate-limits reports per user", async () => {
    const owner = await who.add();
    const r = await who.add();
    const lim = limiter(2);
    const ids = await Promise.all([1, 2, 3].map((n) => publicProject(owner.id, `p${n}`)));
    const send = (id: string) =>
      createReport({ db, user: r, reports: lim }, request({ projectId: id, reason: "spam" }));
    expect((await send(ids[0]!.id)).status).toBe(201);
    expect((await send(ids[1]!.id)).status).toBe(201);
    expect((await send(ids[2]!.id)).status).toBe(429);
  });
});
