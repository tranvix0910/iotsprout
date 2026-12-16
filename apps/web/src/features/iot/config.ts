/** How the browser reaches the broker, from the server's environment. */
export interface MqttConfig {
  /** Shared HS256 secret; the broker verifies tokens with the same MQTT_AUTH_SECRET. */
  secret: string;
  /** MQTT over WebSocket URL the browser connects to, e.g. wss://mqtt.example/mqtt. */
  wsUrl: string;
  /** Host and port a real board connects to with TLS, for the hardware guide. */
  tlsHost: string | undefined;
  tlsPort: number;
}

/** The config, or undefined when MQTT_AUTH_SECRET or MQTT_WS_URL is unset (MQTT is off). */
export function mqttConfig(env: Record<string, string | undefined> = process.env) {
  const secret = env.MQTT_AUTH_SECRET;
  const wsUrl = env.MQTT_WS_URL;
  if (!secret || secret.length < 32 || !wsUrl || !/^wss?:\/\//.test(wsUrl)) return undefined;
  const port = Number(env.MQTT_TLS_PORT ?? 8883);
  return {
    secret,
    wsUrl,
    tlsHost: env.MQTT_TLS_HOST || undefined,
    tlsPort: Number.isInteger(port) && port > 0 && port < 65536 ? port : 8883,
  } satisfies MqttConfig;
}

/** Token lifetime: a page asks for a new one on every (re)connect. */
export const TOKEN_TTL_S = 3600;
/** Long-lived tokens for a physical board, which cannot refresh on its own. */
export const DEVICE_TOKEN_TTL_S = 30 * 24 * 3600;
