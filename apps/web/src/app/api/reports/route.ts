import { createReport } from "@/features/admin/report";
import { createRateLimiter } from "@/features/auth/rateLimit";
import { requestCtx } from "@/features/platform/context";

/** Reports per user per 10 minutes: plenty for real problems, too few to flood the queue. */
const reports = createRateLimiter({ limit: 5, windowMs: 10 * 60_000 });

export async function POST(request: Request) {
  return createReport({ ...(await requestCtx()), reports }, request);
}
