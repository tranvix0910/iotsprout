import { getSessionUser } from "@/auth";
import { getDb } from "@/db";
import { createRateLimiter } from "@/features/auth/rateLimit";
import { readDashboard, writeDashboard, type DashboardCtx } from "@/features/iot/handlers";

/** Every edit saves the whole dashboard; the editor debounces, so this is generous. */
const writes = createRateLimiter({ limit: 60, windowMs: 60_000 });

async function ctx(): Promise<DashboardCtx> {
  const db = getDb();
  const user = db ? await getSessionUser() : null;
  return { db, userId: user?.id, writes };
}

export async function GET() {
  return readDashboard(await ctx());
}

export async function PUT(request: Request) {
  return writeDashboard(await ctx(), request);
}
