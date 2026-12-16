/** Classes, assignments and results against PostgreSQL (skipped without DATABASE_URL). */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db";
import { classes, progress, projects, submissions } from "@/db/schema";
import { emptyProject } from "../canvas/store";
import { saveProgress } from "../lessons/repo";
import { DB_URL, limiter, people, request } from "../platform/testing";
import * as h from "./handlers";
import { joinClass } from "./repo";

let db: Db;
const who = people(() => db);
type U = Awaited<ReturnType<typeof who.add>>;
const BLINK = "arduino-basics/01-blink";
const lessons = new Map([
  [BLINK, 3],
  ["arduino-basics/03-push-button", 3],
]);
const ctx = (user: U | null) => ({
  db,
  user,
  writes: limiter(),
  joins: limiter(),
  lessons,
  lessonTitles: new Map([
    [BLINK, "Blink"],
    ["arduino-basics/03-push-button", "Push button"],
  ]),
});
const json = async (r: Response) => ({ status: r.status, body: await r.json() });

async function makeClass(teacher: U, name = "7B") {
  const r = await json(await h.postClass(ctx(teacher), request({ name })));
  expect(r.status).toBe(201);
  return r.body as { id: string; joinCode: string };
}

describe.skipIf(!DB_URL)("classroom (database)", () => {
  beforeAll(() => {
    db = createDb(DB_URL!);
  });
  afterAll(async () => {
    await who.cleanup();
    await db.$client.end();
  });

  it("joins with a good code; wrong, expired and archived codes fail clearly", async () => {
    const t = await who.add("teacher");
    const l = await who.add();
    const c = await makeClass(t);
    const join = (code: string) => h.postJoin(ctx(l), request({ code }));

    const wrong = await json(await join("ZZZZ9999"));
    expect(wrong).toEqual({
      status: 400,
      body: { error: expect.stringMatching(/No class has that code/) },
    });
    const ok = await json(await join(c.joinCode.toLowerCase().replace(/(....)/, "$1-")));
    expect(ok.body).toMatchObject({ ok: true, classId: c.id, already: false });
    expect((await json(await join(c.joinCode))).body.already).toBe(true);
    expect((await joinClass(db, t.id, c.joinCode)).ok).toBe(false); // the teacher

    await db
      .update(classes)
      .set({ codeExpiresAt: new Date(Date.now() - 1000) })
      .where(eq(classes.id, c.id));
    const l2 = await who.add();
    const expired = await json(await h.postJoin(ctx(l2), request({ code: c.joinCode })));
    expect(expired.body.error).toMatch(/expired/);

    // A new code works again, until the class is archived.
    const fresh = await json(await h.patchClass(ctx(t), c.id, request({ newCode: true }, "PATCH")));
    expect(fresh.body.joinCode).not.toBe(c.joinCode);
    await h.patchClass(ctx(t), c.id, request({ archived: true }, "PATCH"));
    const archived = await json(await h.postJoin(ctx(l2), request({ code: fresh.body.joinCode })));
    expect(archived.body.error).toMatch(/archived/);
  });

  it("join attempts are rate-limited", async () => {
    const l = await who.add();
    const c = { ...ctx(l), joins: limiter(2) };
    await h.postJoin(c, request({ code: "AAAA2222" }));
    await h.postJoin(c, request({ code: "AAAA2223" }));
    expect((await h.postJoin(c, request({ code: "AAAA2224" }))).status).toBe(429);
  });

  it("a teacher never sees another teacher's class or learners, on any route", async () => {
    const t1 = await who.add("teacher");
    const t2 = await who.add("teacher");
    const l = await who.add();
    const c = await makeClass(t1, "Mine");
    await h.postJoin(ctx(l), request({ code: c.joinCode }));
    const a = await json(
      await h.postAssignment(
        ctx(t1),
        c.id,
        request({ kind: "project", title: "Build", starter: emptyProject() }),
      ),
    );
    await h.postStart(ctx(l), a.body.id);
    const [copy] = await db.select().from(projects).where(eq(projects.assignmentId, a.body.id));
    const sub = await json(await h.postSubmit(ctx(l), a.body.id, request({ projectId: copy!.id })));
    expect(sub.status).toBe(200);
    const res = await json(await h.getResults(ctx(t1), c.id));
    const submissionId = res.body.learners[0].assignments[a.body.id].submissionId as string;
    expect(submissionId).toMatch(/^[0-9a-f-]{36}$/);

    const other = ctx(t2);
    expect((await json(await h.listClasses(other))).body.classes).toEqual([]);
    expect((await h.getClass(other, c.id)).status).toBe(404);
    expect((await h.patchClass(other, c.id, request({ name: "Hijack" }, "PATCH"))).status).toBe(
      404,
    );
    expect((await h.deleteMember(other, c.id, l.id)).status).toBe(404);
    expect(
      (await h.postAssignment(other, c.id, request({ kind: "lesson", lessonId: BLINK }))).status,
    ).toBe(404);
    expect((await h.removeAssignment(other, a.body.id)).status).toBe(404);
    expect((await h.getResults(other, c.id)).status).toBe(404);
    expect((await h.getResultsCsv(other, c.id)).status).toBe(404);
    expect((await h.getSubmission(other, submissionId)).status).toBe(404);
    // Even an admin who is not the class's teacher sees nothing through teacher routes.
    const admin = await who.add("admin");
    expect((await h.getResults(ctx(admin), c.id)).status).toBe(404);
    // The real teacher still has it all.
    expect((await h.getSubmission(ctx(t1), submissionId)).status).toBe(200);
    expect((await db.select().from(classes).where(eq(classes.id, c.id)))[0]!.name).toBe("Mine");

    // Removing the learner takes their work out of the teacher's view.
    expect((await h.deleteMember(ctx(t1), c.id, l.id)).status).toBe(204);
    expect((await h.getSubmission(ctx(t1), submissionId)).status).toBe(404);
    expect((await json(await h.getResults(ctx(t1), c.id))).body.learners).toEqual([]);
  });

  it("assignment, submission and late states, results and a safe CSV", async () => {
    const t = await who.add("teacher");
    const ann = await who.add("learner", { name: '=HYPERLINK("http://evil")' });
    const ben = await who.add("learner", { name: "Ben" });
    const outsider = await who.add("learner", { name: "Outsider" });
    const c = await makeClass(t);
    for (const l of [ann, ben]) await h.postJoin(ctx(l), request({ code: c.joinCode }));

    const past = new Date(Date.now() - 3600_000).toISOString();
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const lesson = await json(
      await h.postAssignment(
        ctx(t),
        c.id,
        request({ kind: "lesson", lessonId: BLINK, dueAt: future }),
      ),
    );
    expect(lesson.body.title).toBe("Blink");
    const proj = await json(
      await h.postAssignment(
        ctx(t),
        c.id,
        request({ kind: "project", title: "Night light", starter: emptyProject(), dueAt: past }),
      ),
    );
    expect(
      (
        await h.postAssignment(
          ctx(t),
          c.id,
          request({ kind: "lesson", lessonId: "arduino-basics/99-x" }),
        )
      ).status,
    ).toBe(404);

    // Learners see both with due dates; the outsider sees nothing and cannot start or submit.
    const mine = await json(await h.getMine(ctx(ann)));
    expect(
      mine.body.assignments.map((a: { title: string; state: string }) => [a.title, a.state]),
    ).toEqual([
      ["Night light", "overdue"],
      ["Blink", "not-started"],
    ]);
    expect((await json(await h.getMine(ctx(outsider)))).body.assignments).toEqual([]);
    expect((await h.postStart(ctx(outsider), proj.body.id)).status).toBe(404);

    // Ann finishes the lesson before the due date and hands in the project late.
    await saveProgress(db, ann.id, BLINK, { steps: [1, 2, 3], current: 3 }, 3);
    const start = await json(await h.postStart(ctx(ann), proj.body.id));
    expect((await json(await h.postStart(ctx(ann), proj.body.id))).body.projectId).toBe(
      start.body.projectId,
    );
    const late = await json(
      await h.postSubmit(ctx(ann), proj.body.id, request({ projectId: start.body.projectId })),
    );
    expect(late.body.late).toBe(true);
    // Someone else's project cannot be handed in.
    const [bensOwn] = await db
      .insert(projects)
      .values({ ownerId: ben.id, name: "x", data: emptyProject() })
      .returning();
    expect(
      (await h.postSubmit(ctx(ann), proj.body.id, request({ projectId: bensOwn!.id }))).status,
    ).toBe(404);
    expect(
      (await h.postSubmit(ctx(ann), lesson.body.id, request({ projectId: start.body.projectId })))
        .status,
    ).toBe(400);
    // Ben started the lesson only.
    await saveProgress(db, ben.id, BLINK, { steps: [1], current: 2 }, 3);
    await saveProgress(
      db,
      ann.id,
      BLINK,
      { steps: [], current: 3, quiz: { right: 1, total: 2 } },
      3,
    );
    await db.insert(submissions).values({
      userId: ann.id,
      lessonId: BLINK,
      checkpointId: "wired",
      passed: false,
      data: emptyProject(),
      result: { results: [{ passed: false, reason: "no resistor" }] },
    });
    // Outsider data must never show up.
    await saveProgress(db, outsider.id, BLINK, { steps: [1, 2, 3], current: 3 }, 3);

    const states = Object.fromEntries(
      (await json(await h.getMine(ctx(ann)))).body.assignments.map(
        (a: { title: string; state: string }) => [a.title, a.state],
      ),
    );
    expect(states).toEqual({ Blink: "submitted", "Night light": "late" });

    const r = await json(await h.getResults(ctx(t), c.id));
    const byName = Object.fromEntries(
      r.body.learners.map((l: { name: string }) => [l.name, l]),
    ) as Record<
      string,
      {
        assignments: Record<string, { state: string }>;
        lessons: object;
        quizzes: object;
        checkpoints: object;
      }
    >;
    expect(Object.keys(byName).sort()).toEqual(['=HYPERLINK("http://evil")', "Ben"].sort());
    expect(byName.Ben!.assignments[lesson.body.id]!.state).toBe("in-progress");
    expect(byName.Ben!.assignments[proj.body.id]!.state).toBe("overdue");
    const a = byName['=HYPERLINK("http://evil")']!;
    expect(a.lessons).toEqual({ [BLINK]: { steps: 3, completed: true } });
    expect(a.quizzes).toEqual({ [BLINK]: { score: 1, total: 2 } });
    expect(a.checkpoints).toMatchObject({
      [`${BLINK}#wired`]: { passed: false, reason: "no resistor" },
    });

    const csv = await h.getResultsCsv(ctx(t), c.id);
    expect(csv.headers.get("content-type")).toMatch(/text\/csv/);
    expect(csv.headers.get("content-disposition")).toBe('attachment; filename="7b-results.csv"');
    const text = await csv.text();
    expect(text).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(text).not.toMatch(/(^|,)"?=HYPERLINK/m);
    expect(text).not.toContain("Outsider");
    expect(text).toContain('"Submitted late"');
    expect(text).toContain('"3/3"');
    expect(text).toContain('"1/2"');
    const rows = text.trim().split("\r\n");
    expect(rows).toHaveLength(3);

    // Deleting the assignment deletes the submission; progress stays.
    expect((await h.removeAssignment(ctx(t), proj.body.id)).status).toBe(204);
    expect((await db.select().from(progress).where(eq(progress.userId, ann.id))).length).toBe(1);
  });

  it("validates bodies and ids", async () => {
    const t = await who.add("teacher");
    expect((await h.postClass(ctx(t), request({ name: "" }))).status).toBe(400);
    expect((await h.postClass(ctx(t), request({ name: "x", extra: 1 }))).status).toBe(400);
    expect((await h.getClass(ctx(t), "not-a-uuid")).status).toBe(404);
    expect((await h.patchClass(ctx(t), crypto.randomUUID(), request({}, "PATCH"))).status).toBe(
      400,
    );
    const c = await makeClass(t);
    expect(
      (
        await h.postAssignment(
          ctx(t),
          c.id,
          request({ kind: "project", title: "x", starter: { nope: 1 } }),
        )
      ).status,
    ).toBe(400);
  });
});
