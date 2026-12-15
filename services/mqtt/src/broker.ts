import { Aedes, type AuthenticateError, type Client } from "aedes";
import { allowedTopic } from "./acl.ts";
import { verifyToken } from "./token.ts";

const BAD_CREDENTIALS = 4;

// Aedes clients are plain objects; we remember who each one authenticated as.
const users = new WeakMap<Client, string>();

export interface BrokerOptions {
  /** Shared HS256 secret used to verify client tokens. */
  secret: string;
  now?: () => number;
}

export async function createBroker({ secret, now = Date.now }: BrokerOptions): Promise<Aedes> {
  if (secret.length < 32) throw new Error("MQTT_AUTH_SECRET must be at least 32 characters");
  return Aedes.createBroker({
    // Keeps one connection from flooding the broker with topic filters.
    maxSubscriptions: 100,
    // Sketch messages are small; this bounds memory per packet.
    maximumPacketSize: 256 * 1024,
    authenticate(client, _username, password, done) {
      const userId = password ? verifyToken(password.toString("utf8"), secret, now()) : null;
      if (!userId) {
        const err = new Error("Bad token") as AuthenticateError;
        err.returnCode = BAD_CREDENTIALS;
        return done(err, null);
      }
      users.set(client, userId);
      // Sessions are keyed by client id. Scope it to the user so one user cannot take over
      // another's connection or resume their session (and its queued messages).
      // Aedes reads client.id for session lookup only after authenticate returns.
      client.id = `${userId}/${client.id}`;
      done(null, true);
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
}
