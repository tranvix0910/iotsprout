import { NetworkModule } from "./NetworkModule";

/** The part of an MQTT.js client the bridge uses. Kept structural so sim-core has no
 * runtime dependency on a particular client. MQTT.js takes `string | Buffer` payloads;
 * `P` lets the caller say which type its client wants. */
export interface MqttClientLike<P> {
  connected: boolean;
  publish(topic: string, payload: P, opts: { qos: 0; retain: boolean }): unknown;
  subscribe(filter: string): unknown;
  unsubscribe(filter: string): unknown;
  on(event: "connect" | "close", fn: () => void): unknown;
  on(event: "message", fn: (topic: string, payload: Uint8Array) => void): unknown;
}

/**
 * Connects a NetworkModule to a broker. The sketch sees topics relative to the user's
 * space: the sketch's "led" is "u/<userId>/led" on the broker.
 */
/** MQTT filter rules: `+` and `#` fill a whole level, and `#` only comes last. */
function validFilter(filter: string): boolean {
  const levels = filter.split("/");
  return levels.every(
    (l, i) => (!/[+#]/.test(l) || l === "+" || l === "#") && (l !== "#" || i === levels.length - 1),
  );
}

export function bridgeMqtt<P>(
  client: MqttClientLike<P>,
  userId: string,
  /** Converts outgoing payloads to what the client accepts, e.g. `Buffer.from` in Node. */
  toPayload: (bytes: Uint8Array) => P,
): NetworkModule {
  if (!/^[A-Za-z0-9_-]+$/.test(userId)) throw new Error(`Invalid user id: ${userId}`);
  const prefix = `u/${userId}/`;
  const subscribed = new Set<string>();
  const net = new NetworkModule({
    publish: (topic, payload, retain) => {
      // Wildcards are not valid in a published topic; the broker would drop the client.
      if (!/[+#]/.test(topic))
        client.publish(prefix + topic, toPayload(payload), { qos: 0, retain });
    },
    subscribe: (filter) => {
      // The broker drops a client that sends a malformed filter, and the resubscribe on
      // reconnect would drop it again, so a sketch's bad filter is ignored here.
      if (!validFilter(filter)) return;
      subscribed.add(filter);
      client.subscribe(prefix + filter);
    },
    unsubscribe: (filter) => {
      subscribed.delete(filter);
      client.unsubscribe(prefix + filter);
    },
  });
  net.connected = client.connected;
  client.on("connect", () => {
    net.connected = true;
    // A reconnect may start a fresh session, so subscribe again.
    for (const f of subscribed) client.subscribe(prefix + f);
  });
  client.on("close", () => (net.connected = false));
  client.on("message", (topic, payload) => {
    if (topic.startsWith(prefix)) net.deliver(topic.slice(prefix.length), payload);
  });
  return net;
}
