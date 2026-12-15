import type { z } from "zod";
import type { Db } from "@/db";
import { readLimited } from "../editor/compileProxy";
import type { RateLimiter } from "../auth/rateLimit";
import {
  createProject,
  deleteProject,
  getVisibleProject,
  listProjects,
  updateProject,
  type ProjectRecord,
} from "./repo";
import { CreateBody, describeIssues, ForkBody, MAX_PROJECT_BYTES, UpdateBody } from "./validate";

/** What each route needs; the route files fill it from the session and env, tests directly. */
export interface Ctx {
  db: Db | undefined;
  userId: string | undefined;
  writes: RateLimiter;
}

const err = (status: number, error: string, issues?: string[]) =>
  Response.json(issues ? { error, issues } : { error }, { status });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Someone else's private project and a missing one get the same answer, so ids cannot be probed.
const notFound = () => err(404, "Project not found.");

/** The project as the API returns it; `owned` tells the client whether it may edit it. */
export const toJson = (p: ProjectRecord, viewerId: string | undefined) => ({
  id: p.id,
  name: p.name,
  isPublic: p.isPublic,
  forkedFrom: p.forkedFrom,
  createdAt: p.createdAt,
  updatedAt: p.updatedAt,
  owned: p.ownerId === viewerId,
  data: p.data,
});

type Guard = { db: Db; userId: string } | Response;

function signedIn(ctx: Ctx): Guard {
  if (!ctx.db) return err(503, "Saving projects is not configured on this server.");
  if (!ctx.userId) return err(401, "Sign in to save projects.");
  return { db: ctx.db, userId: ctx.userId };
}

/** signedIn plus one write counted against the user's limit. */
function writer(ctx: Ctx): Guard {
  const g = signedIn(ctx);
  if (g instanceof Response) return g;
  if (!ctx.writes.hit(g.userId)) return err(429, "Too many changes at once. Wait a minute.");
  return g;
}

async function readBody<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.infer<T> | Response> {
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? ""))
    return err(415, "Send JSON (Content-Type: application/json).");
  const raw = await readLimited(request, MAX_PROJECT_BYTES);
  if (raw === undefined) return err(413, "The project is too large (512 KB at most).");
  let json: unknown;
  try {
    json = raw ? JSON.parse(raw) : {};
  } catch {
    return err(400, "The body is not valid JSON.");
  }
  const r = schema.safeParse(json);
  return r.success ? r.data : err(400, "The project is not valid.", describeIssues(r.error));
}

export async function list(ctx: Ctx): Promise<Response> {
  const g = signedIn(ctx);
  if (g instanceof Response) return g;
  return Response.json({ projects: await listProjects(g.db, g.userId) });
}

export async function create(ctx: Ctx, request: Request): Promise<Response> {
  const g = writer(ctx);
  if (g instanceof Response) return g;
  const body = await readBody(request, CreateBody);
  if (body instanceof Response) return body;
  const p = await createProject(g.db, g.userId, body);
  return Response.json(toJson(p, g.userId), { status: 201 });
}

export async function read(ctx: Ctx, id: string): Promise<Response> {
  if (!ctx.db) return err(503, "Saving projects is not configured on this server.");
  if (!UUID.test(id)) return notFound();
  const p = await getVisibleProject(ctx.db, id, ctx.userId);
  return p ? Response.json(toJson(p, ctx.userId)) : notFound();
}

export async function update(ctx: Ctx, id: string, request: Request): Promise<Response> {
  const g = writer(ctx);
  if (g instanceof Response) return g;
  if (!UUID.test(id)) return notFound();
  const body = await readBody(request, UpdateBody);
  if (body instanceof Response) return body;
  const p = await updateProject(g.db, g.userId, id, body);
  return p ? Response.json(toJson(p, g.userId)) : notFound();
}

export async function remove(ctx: Ctx, id: string): Promise<Response> {
  const g = writer(ctx);
  if (g instanceof Response) return g;
  if (!UUID.test(id)) return notFound();
  return (await deleteProject(g.db, g.userId, id))
    ? new Response(null, { status: 204 })
    : notFound();
}

/** Copies a project the user can see (their own or a public one) into their account. */
export async function fork(ctx: Ctx, id: string, request: Request): Promise<Response> {
  const g = writer(ctx);
  if (g instanceof Response) return g;
  if (!UUID.test(id)) return notFound();
  const body = await readBody(request, ForkBody);
  if (body instanceof Response) return body;
  const src = await getVisibleProject(g.db, id, g.userId);
  if (!src) return notFound();
  const name = body.name ?? `${src.name} (fork)`.slice(0, 100);
  const p = await createProject(g.db, g.userId, { name, data: src.data, forkedFrom: src.id });
  return Response.json(toJson(p, g.userId), { status: 201 });
}
