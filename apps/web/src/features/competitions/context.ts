import { getSessionUser } from "@/auth";
import { getDb } from "@/db";
import { createRateLimiter } from "../auth/rateLimit";
import type { Ctx } from "./handlers";
import { serverRunner } from "./runner";

/** Runs per user per minute: each one is 20–40 simulated seconds of physics on the server. */
const runs = createRateLimiter({ limit: 4, windowMs: 60_000 });

export async function requestCtx(): Promise<Ctx> {
  const db = getDb();
  const user = db ? await getSessionUser() : null;
  return { db, userId: user?.id, runs, ...serverRunner };
}
