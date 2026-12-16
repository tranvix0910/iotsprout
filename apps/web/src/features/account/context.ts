import { createRateLimiter } from "../auth/rateLimit";
import { requestCtx } from "../platform/context";
import type { AccountCtx } from "./handlers";

const writes = createRateLimiter({ limit: 20, windowMs: 60_000 });

export async function accountCtx(): Promise<AccountCtx> {
  return { ...(await requestCtx()), writes };
}
