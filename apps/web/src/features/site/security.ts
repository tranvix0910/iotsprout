/**
 * Security headers for every response, built from the environment at `next build` (the
 * same moment NEXT_PUBLIC_* values are inlined). Pages are prerendered, so the policy allows
 * inline scripts instead of using per-request nonces; see docs/SECURITY.md for the trade-off.
 */
type Env = Record<string, string | undefined>;

const originOf = (url: string | undefined) => {
  if (!url) return undefined;
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
};

/** Sentry's ingest origin from a DSN like https://key@o1.ingest.sentry.io/42. */
export const sentryOrigin = (dsn: string | undefined) => originOf(dsn);

export const PLAUSIBLE_DEFAULT_SRC = "https://plausible.io/js/script.js";

/** The Plausible script URL, or undefined when analytics are off. */
export const plausibleScript = (env: Env) =>
  env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN
    ? (env.NEXT_PUBLIC_PLAUSIBLE_SRC ?? PLAUSIBLE_DEFAULT_SRC)
    : undefined;

export function contentSecurityPolicy(env: Env): string {
  const dev = env.NODE_ENV === "development";
  const https = originOf(env.SITE_URL)?.startsWith("https:") ?? false;
  const plausible = originOf(plausibleScript(env));
  const sentry = sentryOrigin(env.NEXT_PUBLIC_SENTRY_DSN);
  // The MQTT broker's WebSocket, when it is on another host than the site (features/iot).
  const mqtt = /^wss?:\/\//.test(env.MQTT_WS_URL ?? "") ? originOf(env.MQTT_WS_URL) : undefined;
  // The esp32-sim service's session WebSocket, which the browser opens itself (features/editor).
  const esp32 = /^wss?:\/\//.test(env.ESP32_SIM_URL ?? "")
    ? originOf(env.ESP32_SIM_URL)
    : undefined;
  const list = (...items: (string | false | undefined)[]) => items.filter(Boolean).join(" ");
  const directives = [
    "default-src 'self'",
    // Next streams prerendered pages with inline scripts; React needs eval only in development.
    // 'wasm-unsafe-eval' lets the robot worker compile Rapier's WebAssembly; it allows only
    // WebAssembly compilation, not JavaScript eval.
    `script-src ${list("'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", dev && "'unsafe-eval'", plausible)}`,
    // Monaco and the part web components set inline styles.
    "style-src 'self' 'unsafe-inline'",
    // Profile avatars can be the sign-in provider's picture (GitHub or Google).
    "img-src 'self' data: blob: https://avatars.githubusercontent.com https://lh3.googleusercontent.com",
    "font-src 'self' data:",
    `connect-src ${list("'self'", plausible, sentry, mqtt, esp32, dev && "ws:")}`,
    // The simulator and the editor run in same-origin module workers.
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    // Sign-in forms post to /api/auth, which redirects to the OAuth provider.
    "form-action 'self' https://github.com https://accounts.google.com",
    "frame-ancestors 'none'",
    https && "upgrade-insecure-requests",
  ];
  return directives.filter(Boolean).join("; ");
}

export function securityHeaders(env: Env): { key: string; value: string }[] {
  const https = originOf(env.SITE_URL)?.startsWith("https:") ?? false;
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(env) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=()",
    },
    ...(https ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
  ];
}
