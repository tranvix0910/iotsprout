import { Aedes, type AuthenticateError, type Client } from "aedes";
import { allowedTopic } from "./acl.ts";
import type { TokenCheck } from "./check.ts";
import { verifyToken } from "./token.ts";

const SERVER_UNAVAILABLE = 3;
const BAD_CREDENTIALS = 4;
/** Connected clients checked at the same time. */
const CHECK_BATCH = 20;

// Aedes clients are plain objects; we remember who each one authenticated as.
const users = new WeakMap<Client, string>();

export interface BrokerOptions {
  /** Shared HS256 secret used to verify client tokens. */
  secret: string;
  now?: () => number;
  /** Asks whether a token was revoked, on connect and then every `recheckMs`. */
  check?: TokenCheck;
  recheckMs?: number;
}

const refuse = (message: string, returnCode: number) =>
  Object.assign(new Error(message), { returnCode }) as AuthenticateError;

export async function createBroker({
  secret,
  now = Date.now,
  check,
  recheckMs = 60_000,
}: BrokerOptions): Promise<Aedes> {
  if (secret.length < 32) throw new Error("MQTT_AUTH_SECRET must be at least 32 characters");
  const tokens = new Map<Client, string>();
  const broker = await Aedes.createBroker({
    // Keeps one connection from flooding the broker with topic filters.
    maxSubscriptions: 100,
    // Sketch messages are small; this bounds memory per packet.
    maximumPacketSize: 256 * 1024,
    authenticate(client, _username, password, done) {
      const token = password?.toString("utf8") ?? "";
      const userId = verifyToken(token, secret, now());
      if (!userId) return done(refuse("Bad token", BAD_CREDENTIALS), null);
      const accept = () => {
        users.set(client, userId);
        if (check) tokens.set(client, token);
        // Sessions are keyed by client id. Scope it to the user so one user cannot take over
        // another's connection or resume their session (and its queued messages).
        // Aedes reads client.id for session lookup only after authenticate calls done.
        client.id = `${userId}/${client.id}`;
        done(null, true);
      };
      if (!check) return accept();
      check(token).then(
        (ok) => (ok ? accept() : done(refuse("Revoked token", BAD_CREDENTIALS), null)),
        // A revoked token must not get in because the web app is down; clients retry.
        () => done(refuse("Cannot check the token", SERVER_UNAVAILABLE), null),
      );
    },
    authorizePublish(client, packet, done) {
      const userId = client && users.get(client);
      // $SYS and other broker-internal topics are never writable by clients.
      if (!userId || !allowedTopic(userId, packet.topic)) return done(new Error("Not authorized"));
      done(null);
    },
    authorizeSubscribe(client, sub, done) {
      const userId = users.get(client);
      // A null subscription makes Aedes answer with the "failure" return code.
      done(null, userId && allowedTopic(userId, sub.topic) ? sub : null);
    },
  });
  if (!check) return broker;

  // Cuts off clients whose token was revoked, or ran out, while they were connected.
  const recheck = async () => {
    for (const client of tokens.keys()) if (client.closed) tokens.delete(client);
    const live = [...tokens];
    for (let i = 0; i < live.length; i += CHECK_BATCH)
      await Promise.all(
        live.slice(i, i + CHECK_BATCH).map(async ([client, token]) => {
          // When the check itself fails, a client that was let in stays until the next round.
          if (await check(token).catch(() => true)) return;
          tokens.delete(client);
          client.close();
        }),
      );
  };
  let timer: NodeJS.Timeout;
  const schedule = () => {
    timer = setTimeout(() => void recheck().finally(() => !broker.closed && schedule()), recheckMs);
    timer.unref();
  };
  schedule();
  broker.once("closed", () => clearTimeout(timer));
  return broker;
}
