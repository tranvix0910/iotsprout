import type { NetworkSink, NetworkTransport } from "./NetworkModule";
import { topicMatches, validFilter, validTopic } from "./topics";

export interface LoopbackMessage {
  topic: string;
  payload: Uint8Array;
  retain: boolean;
  /** Who sent it: the sketch, or something outside it (a test, the page's Network panel). */
  from: "sketch" | "outside";
}

/** Keeps memory bounded however chatty a sketch is. */
const MAX_LOG = 1000;
const MAX_RETAINED = 256;

/**
 * A broker in memory, for one sketch: what the sketch publishes reaches its own
 * subscriptions, retained messages are kept, and `publish` plays a dashboard. The grader
 * uses it to check MQTT lessons without a broker, and the page uses it when no broker is
 * configured or the learner is signed out. Topics are relative to the user's space.
 */
export class LoopbackNetwork implements NetworkTransport {
  readonly subscriptions = new Set<string>();
  readonly retained = new Map<string, Uint8Array>();
  /** Every message, oldest first (the oldest are dropped past 1000). */
  readonly log: LoopbackMessage[] = [];
  private sink: NetworkSink | undefined;
  private listeners: ((m: LoopbackMessage) => void)[] = [];

  /** Starts delivering to `sink`, which is connected at once. */
  attach(sink: NetworkSink): void {
    this.sink = sink;
    sink.setConnected(true);
  }

  /** Stops delivering and forgets the sketch's subscriptions; retained messages stay. */
  detach(): void {
    this.sink?.setConnected(false);
    this.sink = undefined;
    this.subscriptions.clear();
  }

  /** Calls `fn` for every message; returns a function that stops it. */
  onMessage(fn: (m: LoopbackMessage) => void): () => void {
    this.listeners.push(fn);
    return () => (this.listeners = this.listeners.filter((l) => l !== fn));
  }

  /** NetworkTransport: the sketch publishes. */
  publish(topic: string, payload: Uint8Array, retain: boolean): void {
    this.route({ topic, payload, retain, from: "sketch" });
  }

  subscribe(filter: string): void {
    if (!validFilter(filter) || this.subscriptions.has(filter)) return;
    this.subscriptions.add(filter);
    for (const [topic, payload] of this.retained)
      if (topicMatches(filter, topic)) this.sink?.deliver(topic, payload);
  }

  unsubscribe(filter: string): void {
    this.subscriptions.delete(filter);
  }

  /** A message from outside the sketch, as a dashboard would send it. */
  send(topic: string, payload: Uint8Array | string, retain = false): void {
    const bytes = typeof payload === "string" ? new TextEncoder().encode(payload) : payload;
    this.route({ topic, payload: bytes, retain, from: "outside" });
  }

  private route(m: LoopbackMessage): void {
    if (!validTopic(m.topic)) return;
    if (m.retain) {
      // An empty retained message clears the topic, as on a real broker.
      if (m.payload.length === 0) this.retained.delete(m.topic);
      else if (this.retained.size < MAX_RETAINED || this.retained.has(m.topic))
        this.retained.set(m.topic, m.payload);
    }
    this.log.push(m);
    if (this.log.length > MAX_LOG) this.log.shift();
    for (const fn of this.listeners) fn(m);
    if ([...this.subscriptions].some((f) => topicMatches(f, m.topic)))
      this.sink?.deliver(m.topic, m.payload);
  }
}
