import { z } from "zod";
import type { Db } from "@/db";
import type { RateLimiter } from "../auth/rateLimit";
import { readLimited } from "../editor/compileProxy";
import { isComplete, type LessonRef } from "../lessons/progress";
import { listProgress } from "../lessons/repo";
import { findCertificate, getCertificate, issueCertificate, type Certificate } from "./repo";

export interface CertCtx {
  db: Db | undefined;
  userId: string | undefined;
  /** The account's display name, the default name on the certificate. */
  userName: string | null | undefined;
  writes: RateLimiter;
  /** Lessons of each course by slug, from the course content. */
  courses: Map<string, LessonRef[]>;
}

const err = (status: number, error: string) => Response.json({ error }, { status });

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A printable name, one line, no control characters. */
export const CertName = z
  .string()
  .transform((s) => s.replace(/\s+/g, " ").trim())
  .pipe(
    z
      .string()
      .min(1, "Enter the name to show on the certificate.")
      .max(80, "Use at most 80 characters.")
      .regex(/^[^\p{C}<>]+$/u, "Use letters, numbers and punctuation only."),
  );
const IssueBody = z.strictObject({ course: z.string().max(100), name: CertName.optional() });

export const certJson = (c: Certificate) => ({
  id: c.id,
  course: c.courseSlug,
  name: c.name,
  issuedAt: c.issuedAt.toISOString(),
});

function signedIn(ctx: CertCtx) {
  if (!ctx.db) return err(503, "Certificates need accounts, which are off on this server.");
  if (!ctx.userId) return err(401, "Sign in to get a certificate.");
  return { db: ctx.db, userId: ctx.userId };
}

/** GET ?course=<slug>: the signed-in user's certificate for the course, or null. */
export async function getMine(ctx: CertCtx, url: URL): Promise<Response> {
  const g = signedIn(ctx);
  if (g instanceof Response) return g;
  const course = url.searchParams.get("course") ?? "";
  if (!ctx.courses.has(course)) return err(404, "No such course.");
  const c = await findCertificate(g.db, g.userId, course);
  return Response.json({ certificate: c ? certJson(c) : null });
}

/**
 * POST { course, name? }: issues the certificate when every step of every lesson in the course
 * is done in the account's saved progress. The server checks this; the browser's word is not enough.
 */
export async function issue(ctx: CertCtx, request: Request): Promise<Response> {
  const g = signedIn(ctx);
  if (g instanceof Response) return g;
  if (!ctx.writes.hit(g.userId)) return err(429, "Too many requests. Wait a minute.");
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? ""))
    return err(415, "Send JSON (Content-Type: application/json).");
  const raw = await readLimited(request, 1024);
  if (raw === undefined) return err(413, "The request is too large.");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return err(400, "The body is not valid JSON.");
  }
  const body = IssueBody.safeParse(json);
  if (!body.success) return err(400, body.error.issues[0]?.message ?? "Not a valid request.");
  const lessons = ctx.courses.get(body.data.course);
  if (!lessons) return err(404, "No such course.");
  const map = await listProgress(g.db, g.userId);
  const missing = lessons.filter((l) => !isComplete(l, map)).length;
  if (missing)
    return err(
      409,
      `Finish every lesson first: ${missing} ${missing === 1 ? "lesson is" : "lessons are"} not done yet.`,
    );
  const name = body.data.name ?? CertName.safeParse(ctx.userName ?? "").data;
  if (!name) return err(400, "Enter the name to show on the certificate.");
  const c = await issueCertificate(g.db, g.userId, body.data.course, name);
  return Response.json({ certificate: certJson(c) }, { status: 201 });
}

/** A certificate by id for the public page, or undefined (bad id, unknown, or no database). */
export async function lookup(db: Db | undefined, id: string) {
  if (!db || !UUID.test(id)) return undefined;
  return getCertificate(db, id.toLowerCase());
}
