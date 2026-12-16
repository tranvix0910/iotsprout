import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";
import { currentAuthStatus, getSessionUser, type SessionUser } from "@/auth";
import { getDb, type Db } from "@/db";
import type { Role } from "@/db/schema";

export type PageAccess = { db: Db; user: SessionUser } | { off: true };

/**
 * For server components: signed-out visitors go to sign-in, users without one of `roles` get
 * the 403 page. `{ off: true }` when accounts are not configured, so the page can say so.
 */
export async function requirePageUser(path: string, roles?: readonly Role[]): Promise<PageAccess> {
  await connection();
  const db = getDb();
  if (!currentAuthStatus().enabled || !db) return { off: true };
  const user = await getSessionUser();
  if (!user) redirect(`/signin?callbackUrl=${encodeURIComponent(path)}`);
  if (roles && !roles.includes(user.role)) forbidden();
  return { db, user };
}
