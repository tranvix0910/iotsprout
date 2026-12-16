import { getSessionUser } from "@/auth";
import { getDb } from "@/db";
import type { Ctx } from "./http";

export async function requestCtx(): Promise<Ctx> {
  const db = getDb();
  return { db, user: db ? await getSessionUser() : null };
}
