import { and, eq, gt } from "drizzle-orm";
import type { Db } from "@/db";
import { sessions, users, type Role } from "@/db/schema";
import { effectiveRole } from "../auth/roles";

/** Auth.js session cookie names (the __Secure- one on HTTPS). */
export const SESSION_COOKIES = ["__Secure-authjs.session-token", "authjs.session-token"];

/** The role behind a session token, or undefined for no, expired or suspended sessions. */
export async function roleForSession(db: Db, token: string | undefined): Promise<Role | undefined> {
  if (!token) return undefined;
  const [row] = await db
    .select({ id: users.id, email: users.email, role: users.role, suspendedAt: users.suspendedAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.sessionToken, token), gt(sessions.expires, new Date())));
  if (!row || row.suspendedAt) return undefined;
  return effectiveRole(row);
}

/** Which roles may open a page path; undefined when the path is not gated. */
export function rolesFor(path: string): readonly Role[] | undefined {
  if (path === "/admin" || path.startsWith("/admin/")) return ["admin"];
  if (path === "/teach" || path.startsWith("/teach/")) return ["teacher", "admin"];
  return undefined;
}

export type GateDecision = "allow" | "signin" | "forbidden" | "off";

export async function gate(
  db: Db | undefined,
  path: string,
  token: string | undefined,
): Promise<GateDecision> {
  const roles = rolesFor(path);
  if (!roles) return "allow";
  if (!db) return "off";
  const role = await roleForSession(db, token);
  if (!role) return "signin";
  return roles.includes(role) ? "allow" : "forbidden";
}
