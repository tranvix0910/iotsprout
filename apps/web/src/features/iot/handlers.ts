import type { Db } from "@/db";
import type { RateLimiter } from "../auth/rateLimit";
import { readLimited } from "../editor/compileProxy";
import { describeIssues } from "../projects/validate";
import { DashboardBody, parseWidgets } from "./dashboard";
import { getDashboard, saveDashboard } from "./repo";

export interface DashboardCtx {
  db: Db | undefined;
  userId: string | undefined;
  writes: RateLimiter;
}

const err = (status: number, error: string, issues?: string[]) =>
  Response.json(issues ? { error, issues } : { error }, { status });

/** `{ signedIn: false }` with 200 when the dashboard lives in the browser only. */
export async function readDashboard(ctx: DashboardCtx): Promise<Response> {
  if (!ctx.db || !ctx.userId) return Response.json({ signedIn: false });
  const stored = await getDashboard(ctx.db, ctx.userId);
  // A row written by an older version that no longer validates opens as empty, not broken.
  const widgets = stored === undefined ? null : (parseWidgets(stored) ?? []);
  return Response.json({ signedIn: true, widgets });
}

export async function writeDashboard(ctx: DashboardCtx, request: Request): Promise<Response> {
  if (!ctx.db) return err(503, "Saving dashboards is not configured on this server.");
  if (!ctx.userId) return err(401, "Sign in to save your dashboard.");
  if (!ctx.writes.hit(ctx.userId)) return err(429, "Too many changes at once. Wait a minute.");
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? ""))
    return err(415, "Send JSON (Content-Type: application/json).");
  const raw = await readLimited(request, 32 * 1024);
  if (raw === undefined) return err(413, "The dashboard is too large.");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return err(400, "The body is not valid JSON.");
  }
  const body = DashboardBody.safeParse(json);
  if (!body.success) return err(400, "The dashboard is not valid.", describeIssues(body.error));
  await saveDashboard(ctx.db, ctx.userId, body.data.widgets);
  return Response.json({ widgets: body.data.widgets });
}
