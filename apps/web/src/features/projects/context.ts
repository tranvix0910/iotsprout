import { getSessionUser } from "@/auth";
import { getDb } from "@/db";
import { createRateLimiter } from "../auth/rateLimit";
import type { Ctx } from "./handlers";

/** Saves, renames, deletes and forks per user per minute. Autosave sends at most a few. */
const writes = createRateLimiter({ limit: 30, windowMs: 60_000 });

export async function requestCtx(): Promise<Ctx> {
  const db = getDb();
  const user = db ? await getSessionUser() : null;
  return { db, userId: user?.id, writes };
}
