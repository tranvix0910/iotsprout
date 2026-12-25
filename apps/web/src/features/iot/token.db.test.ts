/** Revoking broker tokens against PostgreSQL (skipped without DATABASE_URL). */
import { signToken } from "@iotsprout/mqtt/token";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db";
import { users } from "@/db/schema";
import { DB_URL, limiter, people } from "../platform/testing";
import { mqttConfig } from "./config";
import { tokenAccount } from "./repo";
import { checkToken, issueToken, revokeTokens } from "./token";

const secret = "s".repeat(32);
const config = mqttConfig({ MQTT_AUTH_SECRET: secret, MQTT_WS_URL: "ws://127.0.0.1:1/mqtt" });
let db: Db;
const who = people(() => db);

async function issue(userId: string, query = "") {
  const version = async () => (await tokenAccount(db, userId))!.version;
  const ctx = { config, accounts: true, userId, issues: limiter(), version };
  const res = await issueToken(ctx, new Request(`http://t/${query}`, { method: "POST" }));
  return ((await res.json()) as { token: string }).token;
}
const check = async (token?: string) => {
  const headers = token ? { authorization: `Bearer ${token}` } : undefined;
  return (await checkToken({ db, config }, new Request("http://t/", { method: "POST", headers })))
    .status;
};
const revoke = async (userId: string | undefined, site = "same-origin") => {
  const headers = { "sec-fetch-site": site };
  const request = new Request("http://t/", { method: "DELETE", headers });
  return (await revokeTokens({ db, userId, issues: limiter() }, request)).status;
};

describe.skipIf(!DB_URL)("broker token checks (database)", () => {
  beforeAll(() => {
    db = createDb(DB_URL!);
  });
  afterAll(async () => {
    await who.cleanup();
    await db.$client.end();
  });

  it("revokes the user's board tokens only, and new ones work", async () => {
    const [ada, bob] = [await who.add(), await who.add()];
    const board = await issue(ada.id, "?for=device");
    const page = await issue(ada.id);
    const bobs = await issue(bob.id, "?for=device");
    expect(await check(board)).toBe(204);
    expect(await revoke(ada.id, "cross-site")).toBe(403);
    expect(await revoke(undefined)).toBe(401);
    expect(await check(board)).toBe(204);

    expect(await revoke(ada.id)).toBe(204);
    expect(await check(board)).toBe(401);
    expect(await check(page)).toBe(204);
    expect(await check(bobs)).toBe(204);
    expect(await check(await issue(ada.id, "?for=device"))).toBe(204);
  });

  it("refuses every token of a suspended or deleted user", async () => {
    const eve = await who.add();
    const tokens = [await issue(eve.id), await issue(eve.id, "?for=device")];
    await db.update(users).set({ suspendedAt: new Date() }).where(eq(users.id, eve.id));
    expect(await Promise.all(tokens.map(check))).toEqual([401, 401]);
    await db.delete(users).where(eq(users.id, eve.id));
    expect(await Promise.all(tokens.map(check))).toEqual([401, 401]);
  });

  it("refuses missing, forged and expired tokens, and answers 503 when MQTT is off", async () => {
    const ada = await who.add();
    const exp = Math.floor(Date.now() / 1000) + 60;
    expect(await check()).toBe(401);
    expect(await check(signToken({ sub: ada.id, exp }, "x".repeat(32)))).toBe(401);
    expect(await check(signToken({ sub: ada.id, exp: 1000 }, secret))).toBe(401);
    const off = await checkToken({ db, config: undefined }, new Request("http://t/"));
    expect(off.status).toBe(503);
  });
});
