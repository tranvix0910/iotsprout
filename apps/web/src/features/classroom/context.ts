import { createRateLimiter } from "../auth/rateLimit";
import { lessonTitles, stepCounts } from "../lessons/catalog";
import { requestCtx } from "../platform/context";
import type { ClassCtx } from "./handlers";

const writes = createRateLimiter({ limit: 60, windowMs: 60_000 });
/** Join attempts per user per 10 minutes; a code has 31^8 values, so guessing is hopeless. */
export const joins = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });

export async function classCtx(): Promise<ClassCtx> {
  return { ...(await requestCtx()), writes, lessons: stepCounts(), lessonTitles: lessonTitles() };
}
