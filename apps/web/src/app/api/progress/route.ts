import { getSessionUser } from "@/auth";
import { getDb } from "@/db";
import { createRateLimiter } from "@/features/auth/rateLimit";
import { lessonFacts } from "@/features/lessons/catalog";
import { getProgress, putProgress, type ProgressCtx } from "@/features/lessons/handlers";

/** One update per step the learner finishes or opens; generous for fast clickers. */
const writes = createRateLimiter({ limit: 120, windowMs: 60_000 });

async function ctx(): Promise<ProgressCtx> {
  const db = getDb();
  const user = db ? await getSessionUser() : null;
  return { db, userId: user?.id, writes, lessons: lessonFacts() };
}

export async function GET() {
  return getProgress(await ctx());
}

export async function PUT(request: Request) {
  return putProgress(await ctx(), request);
}
