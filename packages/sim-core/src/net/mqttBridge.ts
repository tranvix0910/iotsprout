import { NetworkModule, type NetworkSink, type NetworkTransport } from "./NetworkModule";
import { topicMatches, validFilter, validTopic } from "./topics";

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
  removeListener(event: "connect" | "close", fn: () => void): unknown;
  removeListener(event: "message", fn: (topic: string, payload: Uint8Array) => void): unknown;
}

export interface MqttTransport extends NetworkTransport {
  /** Unsubscribes the sketch's filters and stops delivering to the sink. */
  close(): void;
}

export const USER_TOPIC_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Carries a sketch's network traffic to a broker. The sketch sees topics relative to the
 * user's space: the sketch's "led" is "u/<userId>/led" on the broker.
 */
export function mqttTransport<P>(
  client: MqttClientLike<P>,
  userId: string,
  /** Converts outgoing payloads to what the client accepts, e.g. `Buffer.from` in Node. */
  toPayload: (bytes: Uint8Array) => P,
  sink: NetworkSink,
): MqttTransport {
  if (!USER_TOPIC_ID.test(userId)) throw new Error(`Invalid user id: ${userId}`);
  const prefix = `u/${userId}/`;
  const subscribed = new Set<string>();
  const onConnect = () => {
    sink.setConnected(true);
    // A reconnect may start a fresh session, so subscribe again.
    for (const f of subscribed) client.subscribe(prefix + f);
  };
  const onClose = () => sink.setConnected(false);
  // The client may be shared (a page's own panel subscribes to the whole space), so only
  // messages matching the sketch's own filters reach it.
  const onMessage = (topic: string, payload: Uint8Array) => {
    if (!topic.startsWith(prefix)) return;
    const own = topic.slice(prefix.length);
    if ([...subscribed].some((f) => topicMatches(f, own))) sink.deliver(own, payload);
  };
  sink.setConnected(client.connected);
  client.on("connect", onConnect);
  client.on("close", onClose);
  client.on("message", onMessage);
  return {
    publish: (topic, payload, retain) => {
      // Wildcards are not valid in a published topic; the broker would drop the client.
      if (validTopic(topic)) client.publish(prefix + topic, toPayload(payload), { qos: 0, retain });
    },
    subscribe: (filter) => {
      // The broker drops a client that sends a malformed filter, and the resubscribe on
      // reconnect would drop it again, so a sketch's bad filter is ignored here.
      if (!validFilter(filter) || subscribed.has(filter)) return;
      subscribed.add(filter);
      client.subscribe(prefix + filter);
    },
    unsubscribe: (filter) => {
      if (!subscribed.delete(filter)) return;
      client.unsubscribe(prefix + filter);
    },
    close: () => {
      client.removeListener("connect", onConnect);
      client.removeListener("close", onClose);
      client.removeListener("message", onMessage);
      for (const f of subscribed) client.unsubscribe(prefix + f);
      subscribed.clear();
    },
  };
}

/** A NetworkModule wired straight to a broker client, for Node (tests, headless runs). */
export function bridgeMqtt<P>(
  client: MqttClientLike<P>,
  userId: string,
  toPayload: (bytes: Uint8Array) => P,
): NetworkModule {
  // The module only calls these after construction, once `transport` exists.
  const net = new NetworkModule({
    publish: (t, p, r) => transport.publish(t, p, r),
    subscribe: (f) => transport.subscribe(f),
    unsubscribe: (f) => transport.unsubscribe(f),
  });
  const transport: NetworkTransport = mqttTransport(client, userId, toPayload, net);
  return net;
}
