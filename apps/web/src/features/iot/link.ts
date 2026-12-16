import {
  LoopbackNetwork,
  mqttTransport,
  type MqttClientLike,
  type NetworkSink,
  type NetworkTransport,
} from "@iotsprout/sim-core";

/** What POST /api/mqtt/token answers (features/iot/token.ts). */
export type TokenAnswer =
  | { status: "off" | "signed-out" }
  | { status: "ok"; token: string; userId: string; prefix: string; url: string; expiresAt: number };

export type LinkState =
  | { mode: "connecting" }
  /** Messages stay in this page: no broker configured, signed out, or the broker failed. */
  | { mode: "local"; reason: "off" | "signed-out" | "error"; message?: string }
  | { mode: "broker"; connected: boolean; userId: string; prefix: string; url: string };

export interface NetMessage {
  /** Relative to the user's space ("garden/moisture"). */
  topic: string;
  payload: Uint8Array;
  text: string;
  retain: boolean;
  /** Date.now() when the page saw it. */
  at: number;
}

/** The MQTT.js client surface used here; MQTT.js's MqttClient satisfies it. */
export interface Client extends MqttClientLike<Uint8Array> {
  end(force?: boolean): unknown;
  options: { password?: string | Buffer };
  on(event: "connect" | "close", fn: () => void): unknown;
  on(
    event: "message",
    fn: (topic: string, payload: Uint8Array, packet: { retain: boolean }) => void,
  ): unknown;
  on(event: "error", fn: (e: Error) => void): unknown;
}

export interface LinkDeps {
  fetchToken(): Promise<TokenAnswer>;
  connect(url: string, opts: { username: string; password: string }): Promise<Client>;
  now?(): number;
}

const MAX_LOG = 200;
const utf8 = new TextDecoder();

/**
 * The page's connection to the user's MQTT space. With a broker configured and the learner
 * signed in, it connects over WebSocket with a token from /api/mqtt/token; otherwise an
 * in-page broker (LoopbackNetwork) carries messages between the sketch and the dashboard.
 * The page subscribes to the whole space for the dashboard; each running sketch gets its
 * own client, as a real board would.
 */
export class IotLink {
  state: LinkState = { mode: "connecting" };
  readonly log: NetMessage[] = [];
  /** A copy of `log` that changes identity on every message, for React's useSyncExternalStore. */
  snapshot: readonly NetMessage[] = [];
  readonly ready: Promise<void>;
  private loop = new LoopbackNetwork();
  private client: Client | undefined;
  private token: Extract<TokenAnswer, { status: "ok" }> | undefined;
  private listeners = new Set<(m: NetMessage) => void>();
  private watchers = new Set<() => void>();
  private closed = false;

  constructor(private readonly deps: LinkDeps) {
    this.loop.onMessage((m) => this.receive(m.topic, m.payload, m.retain));
    this.ready = this.start();
  }

  private async start(): Promise<void> {
    let answer: TokenAnswer;
    try {
      answer = await this.deps.fetchToken();
    } catch {
      return this.setState({
        mode: "local",
        reason: "error",
        message: "Could not get a broker token.",
      });
    }
    if (answer.status !== "ok") return this.setState({ mode: "local", reason: answer.status });
    this.token = answer;
    try {
      const client = await this.open();
      if (this.closed) return void client.end(true);
      this.client = client;
      const { userId, prefix, url } = answer;
      this.setState({ mode: "broker", connected: client.connected, userId, prefix, url });
      client.on("connect", () => {
        client.subscribe(`${prefix}#`);
        this.setState({ mode: "broker", connected: true, userId, prefix, url });
      });
      client.on("close", () =>
        this.setState({ mode: "broker", connected: false, userId, prefix, url }),
      );
      client.on("message", (topic, payload, packet) => {
        if (topic.startsWith(prefix))
          this.receive(topic.slice(prefix.length), payload, packet.retain);
      });
      if (client.connected) client.subscribe(`${prefix}#`);
    } catch (e) {
      this.setState({
        mode: "local",
        reason: "error",
        message: e instanceof Error ? e.message : "Could not reach the broker.",
      });
    }
  }

  /** A client with the current token, refreshed before each reconnect when near expiry. */
  private async open(): Promise<Client> {
    const t = this.token!;
    const client = await this.deps.connect(t.url, { username: "token", password: t.token });
    client.on("close", () => void this.refresh(client));
    // A refused token or a dropped socket emits "error"; without a listener it would throw.
    // The client keeps reconnecting, and the state already shows it as offline.
    client.on("error", () => {});
    return client;
  }

  private async refresh(client: Client): Promise<void> {
    const now = (this.deps.now?.() ?? Date.now()) / 1000;
    if (!this.token || this.token.expiresAt - now > 120) return;
    try {
      const next = await this.deps.fetchToken();
      if (next.status === "ok") {
        this.token = next;
        client.options.password = next.token;
      }
    } catch {
      // Keep reconnecting with the old token; the broker refuses it and we try again.
    }
  }

  private receive(topic: string, payload: Uint8Array, retain: boolean): void {
    const m: NetMessage = { topic, payload, text: utf8.decode(payload), retain, at: Date.now() };
    this.log.push(m);
    if (this.log.length > MAX_LOG) this.log.shift();
    this.snapshot = [...this.log];
    for (const fn of this.listeners) fn(m);
  }

  private setState(s: LinkState): void {
    this.state = s;
    for (const fn of this.watchers) fn();
  }

  /** Every message in the user's space. Returns a function that stops listening. */
  onMessage(fn: (m: NetMessage) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Called whenever `state` changes. */
  watch(fn: () => void): () => void {
    this.watchers.add(fn);
    return () => this.watchers.delete(fn);
  }

  /** Publishes as the dashboard. `topic` is relative to the user's space. */
  publish(topic: string, payload: string, retain = false): void {
    if (this.state.mode === "broker")
      this.client?.publish(this.state.prefix + topic, new TextEncoder().encode(payload), {
        qos: 0,
        retain,
      });
    else this.loop.send(topic, payload, retain);
  }

  /**
   * A network for one run of a sketch. Call `close` when the run stops. Waits until the page
   * knows whether a broker is there.
   */
  async attach(sink: NetworkSink): Promise<NetworkTransport & { close(): void }> {
    await this.ready;
    const s = this.state;
    if (s.mode !== "broker") {
      const loop = this.loop;
      loop.attach(sink);
      return {
        publish: (t, p, r) => loop.publish(t, p, r),
        subscribe: (f) => loop.subscribe(f),
        unsubscribe: (f) => loop.unsubscribe(f),
        close: () => loop.detach(),
      };
    }
    sink.setConnected(false);
    const client = await this.open();
    const transport = mqttTransport(client, s.userId, (b) => b, sink);
    return {
      ...transport,
      close: () => {
        transport.close();
        client.end(true);
      },
    };
  }

  close(): void {
    this.closed = true;
    this.client?.end(true);
    this.loop.detach();
  }
}

/** The browser's link, created on first use and shared by the playground and dashboard. */
let shared: IotLink | undefined;
export function browserLink(): IotLink {
  return (shared ??= new IotLink({
    async fetchToken() {
      const res = await fetch("/api/mqtt/token", { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as TokenAnswer;
    },
    async connect(url, opts) {
      const { default: mqtt } = await import("mqtt");
      return mqtt.connect(url, {
        ...opts,
        clientId: `web-${crypto.randomUUID().slice(0, 8)}`,
        reconnectPeriod: 3000,
        connectTimeout: 10_000,
      }) as unknown as Client;
    },
  }));
}
