import { createHash } from "node:crypto";
import type { Checkpoints, Project } from "@iotsprout/circuit";
import type { GradeResult } from "@iotsprout/grader";
import { z } from "zod";
import type { Db } from "@/db";
import type { RateLimiter } from "../auth/rateLimit";
import { MAX_SKETCH_BYTES, readLimited } from "../editor/compileProxy";
import { competitionById, type Competition } from "./list";
import { leaderboard, saveRun } from "./repo";

/*
 * Competition routes (T15.25). A submission is the learner's sketch only; the server compiles
 * it, runs it in the official circuit, robot and arena (official.ts) with the same lockstep
 * grader the lessons use, and records the time only when every rule passed. Simulated time
 * is deterministic, so the same code always gets the same time, whatever the browser showed.
 *
 * Anti-cheat limits: the robot, circuit and arena are the server's, not the client's (no
 * lighter robot, stronger motors or shorter track); the time comes from the server's run,
 * never from the client; one sketch of at most 64 KB; signed-in users only; a few runs per
 * user per minute and one grading at a time per server process, on a worker thread with a
 * wall-clock cap (runner.ts), so nobody can tie up the physics or stall the server; a run must beat the user's best to replace it.
 */

export interface Ctx {
  db: Db | undefined;
  userId: string | undefined;
  runs: RateLimiter;
  /** Compiles a sketch for the board: the compiler service on the server, a stub in tests. */
  compile(
    code: string,
    board: string,
  ): Promise<{ ok: true; hex: string } | { ok: false; message: string }>;
  /** Grades a project in its arena (grader + worldSandbox). */
  grade(project: Project, hex: string, cp: Checkpoints): Promise<GradeResult>;
  /** The official project and checkpoints of a competition. */
  official(id: Competition["id"]): { project: Project; checkpoints: Checkpoints; score: string };
}

const err = (status: number, error: string) => Response.json({ error }, { status });

const SubmitBody = z.strictObject({ code: z.string().min(1).max(MAX_SKETCH_BYTES) });

/** One grading at a time in this process: a run is 20–40 simulated seconds of physics. */
let busy = false;

/** The grading took longer than its wall-clock cap and was stopped (runner.ts). */
export class GradeTimeout extends Error {}

export async function getBoard(ctx: Ctx, id: string): Promise<Response> {
  const c = competitionById(id);
  if (!c) return err(404, "No such competition.");
  if (!ctx.db) return Response.json({ competition: c.id, configured: false, entries: [] });
  return Response.json({
    competition: c.id,
    configured: true,
    entries: await leaderboard(ctx.db, c.id, ctx.userId),
  });
}

export async function submit(ctx: Ctx, id: string, request: Request): Promise<Response> {
  const c = competitionById(id);
  if (!c) return err(404, "No such competition.");
  if (!ctx.db) return err(503, "Leaderboards are not configured on this server.");
  if (!ctx.userId) return err(401, "Sign in to submit a run.");
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? ""))
    return err(415, "Send JSON (Content-Type: application/json).");
  if (!ctx.runs.hit(ctx.userId)) return err(429, "Too many runs at once. Wait a minute.");
  const raw = await readLimited(request, MAX_SKETCH_BYTES * 6 + 1024);
  if (raw === undefined) return err(413, "The sketch is too long (64 KB at most).");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return err(400, "The body is not valid JSON.");
  }
  const body = SubmitBody.safeParse(json);
  if (!body.success) return err(400, 'Send { "code": "..." } with your sketch.');
  if (busy) return err(503, "Another run is being checked. Try again in a moment.");
  busy = true;
  try {
    const off = ctx.official(c.id);
    const project = { ...off.project, code: body.data.code };
    const compiled = await ctx.compile(project.code, project.board);
    if (!compiled.ok) return err(422, `Your sketch does not compile: ${compiled.message}`);
    let result: GradeResult;
    try {
      result = await ctx.grade(project, compiled.hex, off.checkpoints);
    } catch (e) {
      if (e instanceof GradeTimeout)
        return err(504, "Your run took too long to check and was stopped. Try again later.");
      throw e;
    }
    const results = result.results.map((r) => ({
      label: r.description,
      passed: r.passed,
      reason: r.reason,
    }));
    const time = result.results.find((r) => r.rule.type === off.score)?.value;
    if (!result.passed || time === undefined)
      return Response.json({ accepted: false, results }, { status: 200 });
    const hash = createHash("sha256").update(body.data.code, "utf8").digest("hex");
    const best = await saveRun(ctx.db, {
      userId: ctx.userId,
      competition: c.id,
      timeMs: Math.round(time),
      code: body.data.code,
      codeHash: hash,
    });
    return Response.json({ accepted: true, timeMs: Math.round(time), best, results });
  } finally {
    busy = false;
  }
}
