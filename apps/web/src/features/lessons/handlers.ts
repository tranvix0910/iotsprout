import type { Db } from "@/db";
import type { RateLimiter } from "../auth/rateLimit";
import { readLimited } from "../editor/compileProxy";
import { ProgressBody } from "./progress";
import { scoreQuiz } from "./quizScore";
import { listProgress, saveProgress } from "./repo";

export interface LessonFacts {
  steps: number;
  quiz: { answer: number | number[] }[];
}

export interface ProgressCtx {
  db: Db | undefined;
  userId: string | undefined;
  writes: RateLimiter;
  /** Steps and quiz answers per lesson id, from the course content. */
  lessons: Map<string, LessonFacts>;
}

const err = (status: number, error: string) => Response.json({ error }, { status });

function signedIn(ctx: ProgressCtx) {
  if (!ctx.db) return err(503, "Saving progress is not configured on this server.");
  if (!ctx.userId) return err(401, "Sign in to save progress.");
  return { db: ctx.db, userId: ctx.userId };
}

/** `{ signedIn: false }` (status 200, so the browser logs nothing) when progress stays local. */
export async function getProgress(ctx: ProgressCtx): Promise<Response> {
  if (!ctx.db || !ctx.userId) return Response.json({ signedIn: false });
  return Response.json({ signedIn: true, progress: await listProgress(ctx.db, ctx.userId) });
}

export async function putProgress(ctx: ProgressCtx, request: Request): Promise<Response> {
  const g = signedIn(ctx);
  if (g instanceof Response) return g;
  if (!ctx.writes.hit(g.userId)) return err(429, "Too many updates at once. Wait a minute.");
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? ""))
    return err(415, "Send JSON (Content-Type: application/json).");
  const raw = await readLimited(request, 4096);
  if (raw === undefined) return err(413, "The request is too large.");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return err(400, "The body is not valid JSON.");
  }
  const body = ProgressBody.safeParse(json);
  if (!body.success) return err(400, "The progress is not valid.");
  const lesson = ctx.lessons.get(body.data.lessonId);
  if (!lesson) return err(404, "No such lesson.");
  const total = lesson.steps;
  if (body.data.current > total || body.data.steps.some((s) => s > total))
    return err(400, `That lesson has ${total} steps.`);
  const { answers } = body.data;
  if (answers && answers.length !== lesson.quiz.length)
    return err(400, `That lesson's quiz has ${lesson.quiz.length} questions.`);
  // Scored here from the answers, so a browser cannot claim a score it did not earn.
  const quiz = answers && scoreQuiz(lesson.quiz, answers);
  const saved = await saveProgress(
    g.db,
    g.userId,
    body.data.lessonId,
    { ...body.data, quiz },
    total,
  );
  return Response.json({ lessonId: body.data.lessonId, progress: saved });
}
