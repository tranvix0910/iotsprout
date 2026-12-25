// Entry point: reads config from env vars and starts the listeners.
import { readFileSync } from "node:fs";
import { createBroker } from "./broker.ts";
import { httpCheck } from "./check.ts";
import { closeAll, listenAll } from "./servers.ts";

const env = process.env;
const port = (name: string) => (env[name] ? Number(env[name]) : undefined);
// PEM text, or a path to a PEM file (handy with Docker secrets).
const pem = (value?: string) =>
  value && !value.includes("-----BEGIN") ? readFileSync(value, "utf8") : value;

const secret = env.MQTT_AUTH_SECRET;
if (!secret) {
  console.error("MQTT_AUTH_SECRET is not set; refusing to start an open broker.");
  process.exit(1);
}

const checkUrl = env.MQTT_CHECK_URL;
if (!checkUrl)
  console.warn("MQTT_CHECK_URL is not set; tokens cannot be revoked before they expire.");

const broker = await createBroker({ secret, check: checkUrl ? httpCheck(checkUrl) : undefined });
const servers = await listenAll(broker, {
  host: env.MQTT_HOST,
  tcpPort: port("MQTT_TCP_PORT"),
  tlsPort: port("MQTT_TLS_PORT") ?? 8883,
  wsPort: port("MQTT_WS_PORT") ?? 8080,
  cert: pem(env.MQTT_TLS_CERT),
  key: pem(env.MQTT_TLS_KEY),
});
for (const s of servers) console.log("listening on", s.address());

const shutdown = () => closeAll(servers).then(() => broker.close(() => process.exit(0)));
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
