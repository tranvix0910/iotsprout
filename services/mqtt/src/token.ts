import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Broker tokens: a JWT (RFC 7519) signed with HS256 and the shared MQTT_AUTH_SECRET.
 * Required claims: `sub` (the user id) and `exp` (seconds since the epoch). Board tokens also
 * carry `ver`, the user's token version when it was issued; raising the version revokes them.
 * See README.md for how clients send it.
 */
export interface TokenClaims {
  sub: string;
  exp: number;
  ver?: number;
}

/** User ids become a topic level, so they must not contain `/`, `+`, `#` or NUL. */
export const USER_ID = /^[A-Za-z0-9_-]{1,64}$/;

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const HEADER = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));

function sign(data: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(data).digest();
}

/** Issue a token. The web app does the same with its own JWT library. */
export function signToken(claims: TokenClaims, secret: string): string {
  const body = `${HEADER}.${b64url(JSON.stringify(claims))}`;
  return `${body}.${b64url(sign(body, secret))}`;
}

/** Returns the user id, or null when the token is malformed, forged or expired. */
export function verifyToken(token: string, secret: string, nowMs = Date.now()): string | null {
  return readToken(token, secret, nowMs)?.sub ?? null;
}

/** Returns the claims, or null when the token is malformed, forged or expired. */
export function readToken(token: string, secret: string, nowMs = Date.now()): TokenClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts as [string, string, string];
  const expected = sign(`${header}.${payload}`, secret);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    // Checked after the signature, so only our own JSON is parsed.
    const h = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
    if (h?.alg !== "HS256") return null;
    const c = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof c?.sub !== "string" || !USER_ID.test(c.sub)) return null;
    if (typeof c.exp !== "number" || c.exp * 1000 <= nowMs) return null;
    if (c.ver !== undefined && !Number.isInteger(c.ver)) return null;
    return { sub: c.sub, exp: c.exp, ver: c.ver };
  } catch {
    return null;
  }
}
