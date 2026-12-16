import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { reportReasonEnum, reports, users } from "@/db/schema";
import type { RateLimiter } from "../auth/rateLimit";
import { allow, err, readJson, UUID, type Ctx } from "../platform/http";
import { getVisibleProject } from "../projects/repo";

export const REPORT_REASONS: Record<(typeof reportReasonEnum.enumValues)[number], string> = {
  spam: "Spam or advertising",
  offensive: "Offensive or abusive",
  "personal-info": "Shares someone's personal information",
  copyright: "Copied without permission",
  other: "Something else",
};

export const ReportBody = z.union([
  z.strictObject({
    projectId: z.string().regex(UUID, "not a project id"),
    reason: z.enum(reportReasonEnum.enumValues),
    note: z.string().trim().max(1000).default(""),
  }),
  z.strictObject({
    handle: z.string().max(40),
    reason: z.enum(reportReasonEnum.enumValues),
    note: z.string().trim().max(1000).default(""),
  }),
]);

/**
 * A signed-in user reports a public project or profile. Only what they can see may be
 * reported, never their own, and once per target while the report is open.
 */
export async function createReport(
  ctx: Ctx & { reports: RateLimiter },
  request: Request,
): Promise<Response> {
  const g = allow(ctx);
  if (g instanceof Response) return g;
  if (!ctx.reports.hit(g.user.id))
    return err(429, "You have sent several reports just now. Wait a few minutes.");
  const body = await readJson(request, ReportBody, 4096);
  if (body instanceof Response) return body;

  let target: { projectId: string } | { profileUserId: string };
  if ("projectId" in body) {
    const p = await getVisibleProject(g.db, body.projectId, undefined);
    if (!p) return err(404, "Project not found.");
    if (p.ownerId === g.user.id) return err(400, "You cannot report your own project.");
    target = { projectId: p.id };
  } else {
    const [u] = await g.db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.handle, body.handle.toLowerCase()),
          eq(users.profilePublic, true),
          isNull(users.suspendedAt),
        ),
      );
    if (!u) return err(404, "Profile not found.");
    if (u.id === g.user.id) return err(400, "You cannot report your own profile.");
    target = { profileUserId: u.id };
  }
  const sameTarget =
    "projectId" in target
      ? eq(reports.projectId, target.projectId)
      : eq(reports.profileUserId, target.profileUserId);
  const [dup] = await g.db
    .select({ id: reports.id })
    .from(reports)
    .where(and(eq(reports.reporterId, g.user.id), eq(reports.status, "open"), sameTarget));
  if (dup) return Response.json({ id: dup.id, duplicate: true }, { status: 200 });
  const [row] = await g.db
    .insert(reports)
    .values({ reporterId: g.user.id, reason: body.reason, note: body.note, ...target })
    .returning({ id: reports.id });
  return Response.json({ id: row!.id }, { status: 201 });
}
