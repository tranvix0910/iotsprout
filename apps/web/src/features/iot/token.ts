import { USER_ID, readToken, signToken } from "@iotsprout/mqtt/token";
import type { Db } from "@/db";
import type { RateLimiter } from "../auth/rateLimit";
import { DEVICE_TOKEN_TTL_S, TOKEN_TTL_S, type MqttConfig } from "./config";
import { revokeBoardTokens, tokenAccount } from "./repo";

export interface TokenCtx {
  config: MqttConfig | undefined;
  /** Whether accounts are on at all (sign-in configured and a database). */
  accounts: boolean;
  userId: string | undefined;
  issues: RateLimiter;
  /** The user's current board token version (users.mqtt_token_version). */
  version: () => Promise<number>;
  now?: () => number;
}

const err = (status: number, error: string) =>
  Response.json({ error }, { status, headers: { "cache-control": "no-store" } });

/**
 * POST /api/mqtt/token: a broker token for the signed-in user, in the format
 * services/mqtt/README.md documents. `?for=device` gives a 30-day token for a real board.
 * Answers `{ status: "off" | "signed-out" }` with 200 when MQTT cannot be used, so pages
 * fall back to the in-browser network without logging errors.
 */
export async function issueToken(ctx: TokenCtx, request: Request): Promise<Response> {
  if (!ctx.config) return Response.json({ status: "off" });
  if (!ctx.accounts || !ctx.userId) return Response.json({ status: "signed-out" });
  // User ids become a topic level; Auth.js uses UUIDs, which always fit.
  if (!USER_ID.test(ctx.userId)) return err(500, "This account id cannot be used as a topic.");
  // Tokens are only handed to this site's own pages (a form on another site cannot read
  // the answer, but it should not be able to mint tokens either).
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return err(403, "Request tokens from this site only.");
  if (!ctx.issues.hit(ctx.userId)) return err(429, "Too many tokens requested. Wait a minute.");
  const device = new URL(request.url).searchParams.get("for") === "device";
  // Page tokens carry no version: they last an hour, and revoking boards should not cut them off.
  const ver = device ? await ctx.version() : undefined;
  const now = Math.floor((ctx.now?.() ?? Date.now()) / 1000);
  const exp = now + (device ? DEVICE_TOKEN_TTL_S : TOKEN_TTL_S);
  return Response.json(
    {
      status: "ok",
      token: signToken({ sub: ctx.userId, exp, ver }, ctx.config.secret),
      username: "token",
      userId: ctx.userId,
      prefix: `u/${ctx.userId}/`,
      url: ctx.config.wsUrl,
      tls: ctx.config.tlsHost ? { host: ctx.config.tlsHost, port: ctx.config.tlsPort } : null,
      expiresAt: exp,
    },
    { headers: { "cache-control": "no-store" } },
  );
}

export interface RevokeCtx {
  db: Db | undefined;
  userId: string | undefined;
  issues: RateLimiter;
}

/** DELETE /api/mqtt/token: revokes every board token the signed-in user was given so far. */
export async function revokeTokens(ctx: RevokeCtx, request: Request): Promise<Response> {
  if (!ctx.db || !ctx.userId) return err(401, "Sign in to revoke board credentials.");
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return err(403, "Revoke tokens from this site only.");
  if (!ctx.issues.hit(ctx.userId)) return err(429, "Too many requests. Wait a minute.");
  await revokeBoardTokens(ctx.db, ctx.userId);
  return new Response(null, { status: 204 });
}

/**
 * POST /api/mqtt/check, called by the broker with the client's token as the bearer: 204 while
 * the token is good, 401 once it expired, was revoked, or its user is suspended or deleted.
 */
export async function checkToken(
  ctx: { db: Db | undefined; config: MqttConfig | undefined },
  request: Request,
): Promise<Response> {
  if (!ctx.db || !ctx.config) return err(503, "MQTT is not configured on this server.");
  const token = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const claims = token ? readToken(token, ctx.config.secret) : null;
  const account = claims ? await tokenAccount(ctx.db, claims.sub) : undefined;
  if (!claims || !account || account.suspendedAt) return err(401, "This token is not valid.");
  if (claims.ver !== undefined && claims.ver !== account.version)
    return err(401, "This token was revoked.");
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
