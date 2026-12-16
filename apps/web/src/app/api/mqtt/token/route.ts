import { connection } from "next/server";
import { currentAuthStatus, getSessionUser } from "@/auth";
import { getDb } from "@/db";
import { createRateLimiter } from "@/features/auth/rateLimit";
import { mqttConfig } from "@/features/iot/config";
import { issueToken } from "@/features/iot/token";

/** Each page connection asks once, and again after a reconnect. */
const issues = createRateLimiter({ limit: 30, windowMs: 60_000 });

export async function POST(request: Request) {
  await connection();
  const config = mqttConfig();
  const accounts = currentAuthStatus().enabled && !!getDb();
  const user = config && accounts ? await getSessionUser() : null;
  return issueToken({ config, accounts, userId: user?.id, issues }, request);
}
