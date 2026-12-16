import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { dashboards } from "@/db/schema";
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
