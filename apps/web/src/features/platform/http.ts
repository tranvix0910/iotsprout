import type { z } from "zod";
import type { SessionUser } from "@/auth";
import type { Db } from "@/db";
import type { Role } from "@/db/schema";
import { readLimited } from "../editor/compileProxy";
import { describeIssues } from "../projects/validate";

/** What every platform route needs; route files fill it from the session, tests directly. */
export interface Ctx {
  db: Db | undefined;
  user: SessionUser | null;
}

export const err = (status: number, error: string, issues?: string[]) =>
  Response.json(issues ? { error, issues } : { error }, { status });

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Allowed = { db: Db; user: SessionUser };

/**
 * 503 without a database, 401 signed out, 403 when the user's role is not in `roles`.
 * The role comes from the users row on every request (database sessions), never the client.
 */
export function allow(ctx: Ctx, roles?: readonly Role[]): Allowed | Response {
  if (!ctx.db) return err(503, "Accounts are not configured on this server.");
  if (!ctx.user) return err(401, "Sign in first.");
  if (roles && !roles.includes(ctx.user.role)) return err(403, "You do not have access to this.");
  return { db: ctx.db, user: ctx.user };
}

export const ADMIN = ["admin"] as const;
export const TEACHERS = ["teacher", "admin"] as const;

/** Reads a JSON body of at most `max` bytes and validates it. */
export async function readJson<T extends z.ZodType>(
  request: Request,
  schema: T,
  max = 16 * 1024,
): Promise<z.infer<T> | Response> {
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? ""))
    return err(415, "Send JSON (Content-Type: application/json).");
  const raw = await readLimited(request, max);
  if (raw === undefined) return err(413, "The request is too large.");
  let json: unknown;
  try {
    json = raw ? JSON.parse(raw) : {};
  } catch {
    return err(400, "The body is not valid JSON.");
  }
  const r = schema.safeParse(json);
  return r.success ? r.data : err(400, "The request is not valid.", describeIssues(r.error));
}
