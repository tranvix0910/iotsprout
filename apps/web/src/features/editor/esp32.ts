/**
 * ESP32 boards run in the esp32-sim service (QEMU in its own container). The browser opens a
 * WebSocket to it directly, so ESP32_SIM_URL is the service's public ws:// or wss:// base URL.
 * Both it and ESP32_COMPILER_URL must be set; otherwise ESP32 boards stay off.
 */
export function esp32Session(env: Record<string, string | undefined>): { url: string | null } {
  const sim = env.ESP32_SIM_URL;
  if (!sim || !env.ESP32_COMPILER_URL || !/^wss?:\/\//.test(sim)) return { url: null };
  return { url: new URL("/session", sim).toString() };
}
