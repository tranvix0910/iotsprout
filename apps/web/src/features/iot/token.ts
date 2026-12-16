import { USER_ID, signToken } from "@iotsprout/mqtt/token";
import type { RateLimiter } from "../auth/rateLimit";
import { DEVICE_TOKEN_TTL_S, TOKEN_TTL_S, type MqttConfig } from "./config";

export interface TokenCtx {
  config: MqttConfig | undefined;
  /** Whether accounts are on at all (sign-in configured and a database). */
  accounts: boolean;
  userId: string | undefined;
  issues: RateLimiter;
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
export function issueToken(ctx: TokenCtx, request: Request): Response {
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
  const now = Math.floor((ctx.now?.() ?? Date.now()) / 1000);
  const exp = now + (device ? DEVICE_TOKEN_TTL_S : TOKEN_TTL_S);
  return Response.json(
    {
      status: "ok",
      token: signToken({ sub: ctx.userId, exp }, ctx.config.secret),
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
