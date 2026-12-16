import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { quizScores } from "@/db/schema";
import type { RateLimiter } from "../auth/rateLimit";
import { allow, err, readJson, type Ctx } from "../platform/http";
import { LessonId } from "./progress";

export const QuizBody = z.strictObject({
  lessonId: LessonId,
  answers: z.array(z.number().int().min(0).max(20)).min(1).max(50),
});

export interface QuizCtx extends Ctx {
  /** Right answers per lesson id, from the course content. */
  keys: Map<string, number[]>;
  writes: RateLimiter;
}

/** Scores the learner's answers against the content (the browser's score is not trusted). */
export const scoreQuiz = (key: number[], answers: number[]) =>
  key.reduce((n, a, i) => n + (answers[i] === a ? 1 : 0), 0);

export async function saveQuiz(
  db: Db,
  userId: string,
  lessonId: string,
  answers: number[],
  key: number[],
) {
  const score = scoreQuiz(key, answers);
  await db
    .insert(quizScores)
    .values({ userId, lessonId, answers, score, total: key.length })
    .onConflictDoUpdate({
      target: [quizScores.userId, quizScores.lessonId],
      set: { answers, score, total: key.length, updatedAt: sql`now()` },
    });
  return { score, total: key.length };
}

/**
 * PUT /api/quiz: stores the latest answers once every question is answered. Signed out (or
 * without a database) it answers `{ saved: false }` with 200, so the browser logs nothing.
 */
export async function putQuiz(ctx: QuizCtx, request: Request): Promise<Response> {
  if (!ctx.db || !ctx.user) return Response.json({ saved: false });
  const g = allow(ctx);
  if (g instanceof Response) return g;
  if (!ctx.writes.hit(g.user.id)) return err(429, "Too many updates at once. Wait a minute.");
  const body = await readJson(request, QuizBody, 4096);
  if (body instanceof Response) return body;
  const key = ctx.keys.get(body.lessonId);
  if (!key) return err(404, "That lesson has no quiz.");
  if (body.answers.length !== key.length) return err(400, `Answer all ${key.length} questions.`);
  return Response.json({
    saved: true,
    ...(await saveQuiz(g.db, g.user.id, body.lessonId, body.answers, key)),
  });
}
