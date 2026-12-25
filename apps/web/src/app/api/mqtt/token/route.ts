import { connection } from "next/server";
import { currentAuthStatus, getSessionUser } from "@/auth";
import { getDb } from "@/db";
import { createRateLimiter } from "@/features/auth/rateLimit";
import { mqttConfig } from "@/features/iot/config";
import { tokenAccount } from "@/features/iot/repo";
import { issueToken, revokeTokens } from "@/features/iot/token";

/** Each page connection asks once, and again after a reconnect. */
const issues = createRateLimiter({ limit: 30, windowMs: 60_000 });

export async function POST(request: Request) {
  await connection();
  const config = mqttConfig();
  const db = getDb();
  const accounts = currentAuthStatus().enabled && !!db;
  const user = config && accounts ? await getSessionUser() : null;
  const version = async () => (await tokenAccount(db!, user!.id))?.version ?? 0;
  return issueToken({ config, accounts, userId: user?.id, issues, version }, request);
}

export async function DELETE(request: Request) {
  await connection();
  const user = currentAuthStatus().enabled ? await getSessionUser() : null;
  return revokeTokens({ db: getDb(), userId: user?.id, issues }, request);
}
