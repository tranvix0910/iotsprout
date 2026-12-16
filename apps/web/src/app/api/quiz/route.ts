import { createRateLimiter } from "@/features/auth/rateLimit";
import { quizKeys } from "@/features/lessons/catalog";
import { putQuiz } from "@/features/lessons/quizScore";
import { requestCtx } from "@/features/platform/context";

const writes = createRateLimiter({ limit: 60, windowMs: 60_000 });

export async function PUT(request: Request) {
  return putQuiz({ ...(await requestCtx()), keys: quizKeys(), writes }, request);
}
