import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, plausibleScript, securityHeaders } from "./security";

const directive = (csp: string, name: string) =>
  csp
    .split("; ")
    .find((d) => d.startsWith(`${name} `))
    ?.split(" ")
    .slice(1);

describe("content security policy", () => {
  it("locks down a production build with nothing configured", () => {
    const csp = contentSecurityPolicy({ NODE_ENV: "production" });
    expect(directive(csp, "default-src")).toEqual(["'self'"]);
    expect(directive(csp, "script-src")).not.toContain("'unsafe-eval'");
    // Rapier's WASM in the robot worker; WebAssembly only, not JavaScript eval.
    expect(directive(csp, "script-src")).toContain("'wasm-unsafe-eval'");
    expect(directive(csp, "connect-src")).toEqual(["'self'"]);
    expect(directive(csp, "object-src")).toEqual(["'none'"]);
    expect(directive(csp, "frame-ancestors")).toEqual(["'none'"]);
    expect(csp).not.toContain("upgrade-insecure-requests");
    // Only the sign-in providers' avatar hosts, for profile pictures.
    expect(directive(csp, "img-src")).toEqual([
      "'self'",
      "data:",
      "blob:",
      "https://avatars.githubusercontent.com",
      "https://lh3.googleusercontent.com",
    ]);
  });

  it("allows the MQTT broker's WebSocket origin only when it is configured", () => {
    const csp = contentSecurityPolicy({
      NODE_ENV: "production",
      MQTT_WS_URL: "wss://mqtt.iotsprout.example/mqtt",
    });
    expect(directive(csp, "connect-src")).toEqual(["'self'", "wss://mqtt.iotsprout.example"]);
    expect(
      directive(
        contentSecurityPolicy({ NODE_ENV: "production", MQTT_WS_URL: "nope" }),
        "connect-src",
      ),
    ).toEqual(["'self'"]);
  });

  it("allows the esp32-sim session origin only when it is a WebSocket URL", () => {
    const csp = contentSecurityPolicy({
      NODE_ENV: "production",
      ESP32_SIM_URL: "wss://esp32.iotsprout.example/base",
    });
    expect(directive(csp, "connect-src")).toEqual(["'self'", "wss://esp32.iotsprout.example"]);
    expect(
      directive(
        contentSecurityPolicy({ NODE_ENV: "production", ESP32_SIM_URL: "https://x.example" }),
        "connect-src",
      ),
    ).toEqual(["'self'"]);
  });

  it("allows eval and the HMR socket only in development", () => {
    const csp = contentSecurityPolicy({ NODE_ENV: "development" });
    expect(directive(csp, "script-src")).toContain("'unsafe-eval'");
    expect(directive(csp, "connect-src")).toContain("ws:");
  });

  it("adds the Plausible and Sentry origins only when they are configured", () => {
    const csp = contentSecurityPolicy({
      NODE_ENV: "production",
      NEXT_PUBLIC_PLAUSIBLE_DOMAIN: "iotsprout.com",
      NEXT_PUBLIC_SENTRY_DSN: "https://abc@o1.ingest.sentry.io/42",
    });
    expect(directive(csp, "script-src")).toContain("https://plausible.io");
    expect(directive(csp, "connect-src")).toEqual([
      "'self'",
      "https://plausible.io",
      "https://o1.ingest.sentry.io",
    ]);
  });

  it("ignores a malformed DSN instead of breaking the policy", () => {
    const csp = contentSecurityPolicy({ NEXT_PUBLIC_SENTRY_DSN: "not a url" });
    expect(directive(csp, "connect-src")).toEqual(["'self'"]);
  });

  it("upgrades requests and sends HSTS only for an https site", () => {
    const env = { NODE_ENV: "production", SITE_URL: "https://iotsprout.com" };
    expect(contentSecurityPolicy(env)).toContain("upgrade-insecure-requests");
    expect(securityHeaders(env).map((h) => h.key)).toContain("Strict-Transport-Security");
    expect(securityHeaders({ SITE_URL: "http://localhost:3000" }).map((h) => h.key)).not.toContain(
      "Strict-Transport-Security",
    );
  });
});

describe("plausibleScript", () => {
  it("is off without a domain and supports a self-hosted script", () => {
    expect(plausibleScript({})).toBeUndefined();
    expect(plausibleScript({ NEXT_PUBLIC_PLAUSIBLE_DOMAIN: "x.org" })).toBe(
      "https://plausible.io/js/script.js",
    );
    expect(
      plausibleScript({
        NEXT_PUBLIC_PLAUSIBLE_DOMAIN: "x.org",
        NEXT_PUBLIC_PLAUSIBLE_SRC: "https://stats.x.org/js/script.js",
      }),
    ).toBe("https://stats.x.org/js/script.js");
  });
});
