import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { users, type Role } from "@/db/schema";

const normalize = (email: string) => email.normalize("NFKC").toLowerCase().trim();

/** Addresses in ADMIN_EMAILS (comma or space separated), normalized like Auth.js does. */
type Env = Record<string, string | undefined>;

export function adminEmails(env: Env = process.env): Set<string> {
  return new Set(
    (env.ADMIN_EMAILS ?? "")
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(normalize),
  );
}

/** True when the address is listed in ADMIN_EMAILS; such users are always admins. */
export const isBootstrapAdmin = (email: string | null | undefined, env: Env = process.env) =>
  !!email && adminEmails(env).has(normalize(email));

/** The users row fields the session is built from. */
export interface UserRow {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
  role?: Role | null;
  suspendedAt?: Date | null;
}

/** The role a user acts with: ADMIN_EMAILS wins over the stored role. */
export const effectiveRole = (u: UserRow, env: Env = process.env): Role =>
  isBootstrapAdmin(u.email, env) ? "admin" : (u.role ?? "learner");

/** A suspended user has no session at all, so every signed-in check refuses them. */
export const isSuspended = (u: { suspendedAt?: Date | null } | null | undefined) =>
  !!u?.suspendedAt;

/**
 * The Auth.js signIn callback: suspended users get "AccessDenied" for every method. For email
 * links that includes asking for one, since the user row is found by address before sending.
 */
export async function maySignIn(db: Db | undefined, user: UserRow): Promise<boolean> {
  if (isSuspended(user)) return false;
  if (!db || !user.email) return true;
  const [row] = await db
    .select({ suspendedAt: users.suspendedAt })
    .from(users)
    .where(eq(users.email, user.email));
  return !isSuspended(row);
}
