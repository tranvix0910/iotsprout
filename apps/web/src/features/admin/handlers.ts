import { z } from "zod";
import { roleEnum } from "@/db/schema";
import { ADMIN, allow, err, readJson, UUID, type Ctx } from "../platform/http";
import {
  actOnReport,
  listAudit,
  listReports,
  searchUsers,
  setRole,
  setSuspended,
  userDetail,
  type AdminResult,
} from "./repo";
import { learningStats } from "./stats";

const Reason = z.string().trim().min(3, "Say why (at least 3 characters).").max(500);

export const UserChange = z
  .strictObject({
    role: z.enum(roleEnum.enumValues).optional(),
    suspended: z.boolean().optional(),
    reason: Reason,
  })
  .refine((b) => b.role !== undefined || b.suspended !== undefined, "Nothing to change.");

export const ReportDecision = z.strictObject({
  action: z.enum(["dismiss", "unpublish", "delete", "suspend"]),
  reason: Reason,
});

const done = (r: AdminResult) => (r.ok ? Response.json({ ok: true }) : err(r.status, r.error));

export async function getUsers(ctx: Ctx, url: URL): Promise<Response> {
  const g = allow(ctx, ADMIN);
  if (g instanceof Response) return g;
  const q = (url.searchParams.get("q") ?? "").slice(0, 100);
  return Response.json({ users: await searchUsers(g.db, q) });
}

export async function getUser(ctx: Ctx, id: string): Promise<Response> {
  const g = allow(ctx, ADMIN);
  if (g instanceof Response) return g;
  const u = await userDetail(g.db, id.slice(0, 100));
  return u ? Response.json(u) : err(404, "No such user.");
}

export async function patchUser(ctx: Ctx, id: string, request: Request): Promise<Response> {
  const g = allow(ctx, ADMIN);
  if (g instanceof Response) return g;
  const body = await readJson(request, UserChange);
  if (body instanceof Response) return body;
  if (body.role !== undefined) {
    const r = await setRole(g.db, g.user.id, id, body.role, body.reason);
    if (!r.ok) return done(r);
  }
  if (body.suspended !== undefined)
    return done(await setSuspended(g.db, g.user.id, id, body.suspended, body.reason));
  return done({ ok: true });
}

export async function getReports(ctx: Ctx, url: URL): Promise<Response> {
  const g = allow(ctx, ADMIN);
  if (g instanceof Response) return g;
  const status = url.searchParams.get("status") === "closed" ? "closed" : "open";
  return Response.json({ reports: await listReports(g.db, status) });
}

export async function decideReport(ctx: Ctx, id: string, request: Request): Promise<Response> {
  const g = allow(ctx, ADMIN);
  if (g instanceof Response) return g;
  if (!UUID.test(id)) return err(404, "No such report.");
  const body = await readJson(request, ReportDecision);
  if (body instanceof Response) return body;
  return done(await actOnReport(g.db, g.user.id, id, body.action, body.reason));
}

export async function getAudit(ctx: Ctx): Promise<Response> {
  const g = allow(ctx, ADMIN);
  if (g instanceof Response) return g;
  return Response.json({ entries: await listAudit(g.db) });
}

export async function getStats(ctx: Ctx): Promise<Response> {
  const g = allow(ctx, ADMIN);
  if (g instanceof Response) return g;
  return Response.json(await learningStats(g.db));
}
