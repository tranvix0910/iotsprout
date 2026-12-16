/**
 * Helpers for the platform route tests. Database tests need DATABASE_URL (migrated) and skip
 * otherwise, like the project route tests; the `database` CI job runs them.
 */
import { join } from "node:path";
import { inArray } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { SessionUser } from "@/auth";
import { createDb, type Db } from "@/db";
import { users, type Role } from "@/db/schema";
import { createRateLimiter } from "../auth/rateLimit";

export const DB_URL = process.env.DATABASE_URL;

export const limiter = (limit = 10_000) => createRateLimiter({ limit, windowMs: 60_000 });

export const request = (body?: unknown, method = "POST", type = "application/json") =>
  new Request("http://test/api", {
    method,
    headers: { "content-type": type },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

export const asUser = (
  id: string,
  role: Role = "learner",
  email = `${id}@test.local`,
): SessionUser => ({
  id,
  name: null,
  email,
  image: null,
  role,
});

/** Creates users for one test file and deletes them (and everything cascading) afterwards. */
export function people(db: () => Db) {
  const ids: string[] = [];
  return {
    async add(role: Role = "learner", extra: Partial<typeof users.$inferInsert> = {}) {
      const id = crypto.randomUUID();
      ids.push(id);
      await db()
        .insert(users)
        .values({ id, email: `${id}@test.local`, role, ...extra });
      return asUser(id, role, extra.email ?? `${id}@test.local`);
    },
    async cleanup() {
      if (ids.length) await db().delete(users).where(inArray(users.id, ids));
    },
  };
}

/**
 * A fresh, migrated database of its own, for tests that count across whole tables (statistics)
 * and so must not see rows other test files write at the same time.
 */
export async function isolatedDb(url: string): Promise<{ db: Db; drop(): Promise<void> }> {
  const name = `iotsprout_t_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const admin = createDb(url);
  await admin.$client.query(`create database ${name}`);
  const u = new URL(url);
  u.pathname = `/${name}`;
  const db = createDb(u.toString());
  // drop() force-closes connections that are still shutting down; that error is expected.
  db.$client.on("error", (e: Error & { code?: string }) => {
    if (e.code !== "57P01") throw e;
  });
  await migrate(db, { migrationsFolder: join(process.cwd(), "drizzle") });
  return {
    db,
    async drop() {
      await db.$client.end();
      await admin.$client.query(`drop database if exists ${name} with (force)`);
      await admin.$client.end();
    },
  };
}
