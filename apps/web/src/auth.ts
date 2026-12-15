import { DrizzleAdapter } from "@auth/drizzle-adapter";
import NextAuth, { type NextAuthConfig } from "next-auth";
import type { Provider } from "next-auth/providers";
import GitHub from "next-auth/providers/github";
import Google from "next-auth/providers/google";
import { getDb } from "./db";
import { accounts, sessions, users, verificationTokens, type Role } from "./db/schema";
import { pickTransport } from "./features/auth/mail";
import { authStatus } from "./features/auth/providers";
import { createRateLimiter } from "./features/auth/rateLimit";

/** Sign-in links one address can request per 10 minutes, so the form cannot be used to spam. */
export const emailLimiter = createRateLimiter({ limit: 3, windowMs: 10 * 60_000 });

export function currentAuthStatus() {
  return authStatus(process.env, !!pickTransport());
}

/** Built per request from the environment, so a build with no variables set still works. */
function config(): NextAuthConfig {
  const status = currentAuthStatus();
  const on = (id: string) => status.providers.some((p) => p.id === id && p.configured);
  const db = getDb();
  const transport = pickTransport();
  const providers: Provider[] = [];
  if (on("github")) providers.push(GitHub);
  if (on("google")) providers.push(Google);
  if (on("email") && transport && db)
    providers.push({
      id: "email",
      type: "email",
      name: "Email",
      maxAge: 10 * 60,
      async sendVerificationRequest({ identifier, url }) {
        if (!emailLimiter.hit(identifier))
          throw new Error("Too many sign-in links requested for this address.");
        await transport.send({ to: identifier, url });
      },
    });
  return {
    providers,
    adapter: db
      ? DrizzleAdapter(db, {
          usersTable: users,
          accountsTable: accounts,
          sessionsTable: sessions,
          verificationTokensTable: verificationTokens,
        })
      : undefined,
    // Database sessions: the browser holds only an opaque, httpOnly session cookie.
    session: { strategy: "database", maxAge: 30 * 24 * 3600 },
    pages: { signIn: "/signin", verifyRequest: "/signin/check-email", error: "/signin" },
    callbacks: {
      session({ session, user }) {
        const role = (user as { role?: Role }).role ?? "learner";
        return { ...session, user: { ...session.user, id: user.id, role } };
      },
    },
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth(config);

export interface SessionUser {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  role: Role;
}

/** The signed-in user, or null when signed out or when sign-in is not configured. */
export async function getSessionUser(): Promise<SessionUser | null> {
  if (!currentAuthStatus().enabled) return null;
  const session = await auth();
  const u = session?.user as Partial<SessionUser> | undefined;
  if (!u?.id) return null;
  return {
    id: u.id,
    name: u.name ?? null,
    email: u.email ?? null,
    image: u.image ?? null,
    role: u.role ?? "learner",
  };
}
