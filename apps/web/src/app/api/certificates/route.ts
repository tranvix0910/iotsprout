import { getSessionUser } from "@/auth";
import { getDb } from "@/db";
import { createRateLimiter } from "@/features/auth/rateLimit";
import { getMine, issue, type CertCtx } from "@/features/certificates/handlers";
import { catalog } from "@/features/lessons/catalog";
import { summarize } from "@/features/lessons/summary";

const writes = createRateLimiter({ limit: 10, windowMs: 60_000 });

async function ctx(): Promise<CertCtx> {
  const db = getDb();
  const user = db ? await getSessionUser() : null;
  return {
    db,
    userId: user?.id,
    userName: user?.name,
    writes,
    courses: new Map(catalog().map((c) => [c.course.slug, summarize(c).lessons])),
  };
}

export async function GET(request: Request) {
  return getMine(await ctx(), new URL(request.url));
}

export async function POST(request: Request) {
  return issue(await ctx(), request);
}
