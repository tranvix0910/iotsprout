import { readToken, verifyToken } from "@iotsprout/mqtt/token";
import { describe, expect, it } from "vitest";
import { createRateLimiter } from "../auth/rateLimit";
import { mqttConfig } from "./config";
import { issueToken, type TokenCtx } from "./token";

const secret = "s".repeat(32);
const config = mqttConfig({ MQTT_AUTH_SECRET: secret, MQTT_WS_URL: "ws://127.0.0.1:1/mqtt" });
const NOW = 1_800_000_000_000;
const ctx = (over: Partial<TokenCtx> = {}): TokenCtx => ({
  config,
  accounts: true,
  userId: "user-1",
  issues: createRateLimiter({ limit: 100, windowMs: 60_000 }),
  version: async () => 3,
  now: () => NOW,
  ...over,
});
const req = (query = "", site?: string) =>
  new Request(`http://test/api/mqtt/token${query}`, {
    method: "POST",
    headers: site ? { "sec-fetch-site": site } : {},
  });

describe("mqttConfig", () => {
  it("is off without a long enough secret or a ws(s) URL", () => {
    expect(mqttConfig({})).toBeUndefined();
    expect(mqttConfig({ MQTT_AUTH_SECRET: "short", MQTT_WS_URL: "wss://x/mqtt" })).toBeUndefined();
    expect(mqttConfig({ MQTT_AUTH_SECRET: secret, MQTT_WS_URL: "http://x" })).toBeUndefined();
  });

  it("reads the TLS host and falls back to port 8883", () => {
    const base = { MQTT_AUTH_SECRET: secret, MQTT_WS_URL: "wss://m.example/mqtt" };
    expect(mqttConfig(base)).toMatchObject({ tlsHost: undefined, tlsPort: 8883 });
    expect(
      mqttConfig({ ...base, MQTT_TLS_HOST: "m.example", MQTT_TLS_PORT: "99999" }),
    ).toMatchObject({ tlsHost: "m.example", tlsPort: 8883 });
    expect(mqttConfig({ ...base, MQTT_TLS_PORT: "8884" })?.tlsPort).toBe(8884);
  });
});

describe("POST /api/mqtt/token", () => {
  it("issues a token the broker accepts, for the user's own prefix, valid one hour", async () => {
    const res = await issueToken(ctx(), req());
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      status: "ok",
      username: "token",
      userId: "user-1",
      prefix: "u/user-1/",
      url: "ws://127.0.0.1:1/mqtt",
      tls: null,
      expiresAt: NOW / 1000 + 3600,
    });
    expect(verifyToken(body.token as string, secret, NOW)).toBe("user-1");
    expect(verifyToken(body.token as string, secret, NOW + 3601_000)).toBeNull();
    expect(verifyToken(body.token as string, "x".repeat(32), NOW)).toBeNull();
  });

  it("gives a real board a 30-day token", async () => {
    const body = (await (await issueToken(ctx(), req("?for=device"))).json()) as {
      expiresAt: number;
      token: string;
    };
    expect(body.expiresAt).toBe(NOW / 1000 + 30 * 24 * 3600);
    // Only board tokens carry the version, so revoking them leaves open pages connected.
    expect(readToken(body.token, secret, NOW)?.ver).toBe(3);
    const page = (await (await issueToken(ctx(), req())).json()) as { token: string };
    expect(readToken(page.token, secret, NOW)?.ver).toBeUndefined();
  });

  it("says off or signed-out instead of failing", async () => {
    expect(await (await issueToken(ctx({ config: undefined }), req())).json()).toEqual({
      status: "off",
    });
    expect(await (await issueToken(ctx({ accounts: false }), req())).json()).toEqual({
      status: "signed-out",
    });
    expect(await (await issueToken(ctx({ userId: undefined }), req())).json()).toEqual({
      status: "signed-out",
    });
  });

  it("refuses other sites, ids that cannot be a topic level, and floods", async () => {
    expect((await issueToken(ctx(), req("", "cross-site"))).status).toBe(403);
    expect((await issueToken(ctx(), req("", "same-origin"))).status).toBe(200);
    expect((await issueToken(ctx({ userId: "a/b" }), req())).status).toBe(500);
    const limited = ctx({ issues: createRateLimiter({ limit: 2, windowMs: 60_000 }) });
    const answers = await Promise.all([1, 2, 3].map(() => issueToken(limited, req())));
    expect(answers.map((r) => r.status)).toEqual([200, 200, 429]);
  });
});
