import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { dashboards, users } from "@/db/schema";
import type { Widget } from "./dashboard";

export async function getDashboard(db: Db, userId: string): Promise<Widget[] | undefined> {
  const [row] = await db
    .select({ widgets: dashboards.widgets })
    .from(dashboards)
    .where(eq(dashboards.userId, userId));
  return row?.widgets as Widget[] | undefined;
}

export async function saveDashboard(db: Db, userId: string, widgets: Widget[]): Promise<void> {
  const now = new Date();
  await db
    .insert(dashboards)
    .values({ userId, widgets, updatedAt: now })
    .onConflictDoUpdate({ target: dashboards.userId, set: { widgets, updatedAt: now } });
}

/** What decides whether a user's broker tokens are good; undefined when the user is gone. */
export async function tokenAccount(db: Db, userId: string) {
  const [row] = await db
    .select({ version: users.mqttTokenVersion, suspendedAt: users.suspendedAt })
    .from(users)
    .where(eq(users.id, userId));
  return row;
}

export async function revokeBoardTokens(db: Db, userId: string): Promise<void> {
  await db
    .update(users)
    .set({ mqttTokenVersion: sql`${users.mqttTokenVersion} + 1` })
    .where(eq(users.id, userId));
}
