import { createHmac } from "node:crypto";

/** How long a session ticket can be used to open a session; esp32-sim allows at most 120 s. */
const TICKET_S = 60;

/**
 * ESP32 boards run in the esp32-sim service (QEMU in its own container). The browser opens a
 * WebSocket to it directly, so ESP32_SIM_URL is the service's public ws:// or wss:// base URL.
 * Both it and ESP32_COMPILER_URL must be set; otherwise ESP32 boards stay off.
 *
 * With ESP32_SESSION_SECRET (the service's SESSION_SECRET), the URL carries a short-lived
 * ticket, "<expiry unix s>.<hex HMAC-SHA256 of the expiry>", so only visitors of this site can
 * open sessions.
 */
export function esp32Session(
  env: Record<string, string | undefined>,
  now = Date.now(),
): { url: string | null } {
  const sim = env.ESP32_SIM_URL;
  if (!sim || !env.ESP32_COMPILER_URL || !/^wss?:\/\//.test(sim)) return { url: null };
  // Append to the base path, so a proxied base such as wss://<host>/esp32 keeps its prefix.
  const url = new URL(sim);
  url.pathname = url.pathname.replace(/\/$/, "") + "/session";
  const secret = env.ESP32_SESSION_SECRET;
  if (secret) {
    const expiry = String(Math.floor(now / 1000) + TICKET_S);
    const mac = createHmac("sha256", secret).update(expiry).digest("hex");
    url.searchParams.set("ticket", `${expiry}.${mac}`);
  }
  return { url: url.toString() };
}
