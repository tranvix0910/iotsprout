/**
 * Every admin and teacher route refuses the wrong role on the server, before it reads the
 * database (the fake database below throws if anything touches it).
 */
import { describe, expect, it } from "vitest";
import type { Db } from "@/db";
import type { Role } from "@/db/schema";
import * as admin from "../admin/handlers";
import * as classroom from "../classroom/handlers";
import { effectiveRole, isBootstrapAdmin, adminEmails } from "../auth/roles";
import { rolesFor } from "./gate";
import { asUser, limiter, request } from "./testing";

const untouchable = new Proxy({} as Db, {
  get() {
    throw new Error("the database was touched");
  },
});
const ID = "00000000-0000-4000-8000-000000000000";
const ctx = (role: Role | null) => ({
  db: untouchable,
  user: role ? asUser("u1", role) : null,
  writes: limiter(),
  joins: limiter(),
  lessons: new Map([["arduino-basics/01-blink", 3]]),
});
const url = new URL("http://test/api/admin/users?q=a");

type Route = [string, (c: ReturnType<typeof ctx>) => Promise<Response>];

const adminRoutes: Route[] = [
  ["GET /api/admin/users", (c) => admin.getUsers(c, url)],
  ["GET /api/admin/users/[id]", (c) => admin.getUser(c, ID)],
  [
    "PATCH /api/admin/users/[id]",
    (c) => admin.patchUser(c, ID, request({ role: "admin", reason: "because" }, "PATCH")),
  ],
  ["GET /api/admin/reports", (c) => admin.getReports(c, url)],
  [
    "POST /api/admin/reports/[id]",
    (c) => admin.decideReport(c, ID, request({ action: "dismiss", reason: "fine" })),
  ],
  ["GET /api/admin/audit", (c) => admin.getAudit(c)],
  ["GET /api/admin/stats", (c) => admin.getStats(c)],
];

const teacherRoutes: Route[] = [
  ["GET /api/classes", (c) => classroom.listClasses(c)],
  ["POST /api/classes", (c) => classroom.postClass(c, request({ name: "A" }))],
  ["GET /api/classes/[id]", (c) => classroom.getClass(c, ID)],
  ["PATCH /api/classes/[id]", (c) => classroom.patchClass(c, ID, request({ name: "B" }, "PATCH"))],
  ["DELETE /api/classes/[id]/members/[userId]", (c) => classroom.deleteMember(c, ID, "x")],
  [
    "POST /api/classes/[id]/assignments",
    (c) =>
      classroom.postAssignment(
        c,
        ID,
        request({ kind: "lesson", lessonId: "arduino-basics/01-blink" }),
      ),
  ],
  ["DELETE /api/assignments/[id]", (c) => classroom.removeAssignment(c, ID)],
  ["GET /api/classes/[id]/results", (c) => classroom.getResults(c, ID)],
  ["GET /api/classes/[id]/results?format=csv", (c) => classroom.getResultsCsv(c, ID)],
  ["GET /api/submissions/[id]", (c) => classroom.getSubmission(c, ID)],
];

describe("admin routes", () => {
  it.each(adminRoutes)("%s: 403 for learners and teachers, 401 signed out", async (_, call) => {
    expect((await call(ctx("learner"))).status).toBe(403);
    expect((await call(ctx("teacher"))).status).toBe(403);
    expect((await call(ctx(null))).status).toBe(401);
    expect((await call({ ...ctx("admin"), db: undefined as unknown as Db })).status).toBe(503);
  });
});

describe("teacher routes", () => {
  it.each(teacherRoutes)("%s: 403 for learners, 401 signed out", async (_, call) => {
    expect((await call(ctx("learner"))).status).toBe(403);
    expect((await call(ctx(null))).status).toBe(401);
  });
});

describe("pages behind the proxy", () => {
  it("gates /admin for admins and /teach for teachers and admins", () => {
    expect(rolesFor("/admin")).toEqual(["admin"]);
    expect(rolesFor("/admin/users/abc")).toEqual(["admin"]);
    expect(rolesFor("/teach")).toEqual(["teacher", "admin"]);
    expect(rolesFor("/teach/submissions/x")).toEqual(["teacher", "admin"]);
    expect(rolesFor("/administrator")).toBeUndefined();
    expect(rolesFor("/teacher")).toBeUndefined();
    expect(rolesFor("/playground")).toBeUndefined();
  });
});

describe("ADMIN_EMAILS", () => {
  const env = { ADMIN_EMAILS: " Ada@Example.com, grace@example.com\nlin@example.com " };

  it("parses comma, space and newline separated addresses, case-insensitively", () => {
    expect([...adminEmails(env)]).toEqual([
      "ada@example.com",
      "grace@example.com",
      "lin@example.com",
    ]);
    expect(isBootstrapAdmin("ADA@example.com", env)).toBe(true);
    expect(isBootstrapAdmin("eve@example.com", env)).toBe(false);
    expect(isBootstrapAdmin(null, env)).toBe(false);
    expect(adminEmails({}).size).toBe(0);
  });

  it("makes listed users admins whatever their stored role", () => {
    expect(effectiveRole({ id: "1", email: "grace@example.com", role: "learner" }, env)).toBe(
      "admin",
    );
    expect(effectiveRole({ id: "2", email: "eve@example.com", role: "teacher" }, env)).toBe(
      "teacher",
    );
    expect(effectiveRole({ id: "3", email: "eve@example.com" }, env)).toBe("learner");
  });
});
