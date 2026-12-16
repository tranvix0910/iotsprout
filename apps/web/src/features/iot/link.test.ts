import { EventEmitter } from "node:events";
import type { NetworkSink } from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { IotLink, type Client, type TokenAnswer } from "./link";

const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

/** A broker in a test: every fake client sees every publish (no ACL; the broker tests do that). */
class Hub {
  clients: FakeClient[] = [];
  route(topic: string, payload: Uint8Array, retain: boolean) {
    for (const c of this.clients)
      if (c.subs.some((f) => f === topic || (f.endsWith("/#") && topic.startsWith(f.slice(0, -1)))))
        c.emit("message", topic, payload, { retain });
  }
}
class FakeClient extends EventEmitter implements Client {
  connected = false;
  subs: string[] = [];
  ended = false;
  options: { password?: string } = {};
  constructor(private hub: Hub) {
    super();
    hub.clients.push(this);
  }
  publish(topic: string, payload: Uint8Array, o: { retain: boolean }) {
    this.hub.route(topic, payload, o.retain);
  }
  subscribe(f: string) {
    this.subs.push(f);
  }
  unsubscribe(f: string) {
    this.subs = this.subs.filter((s) => s !== f);
  }
  end() {
    this.ended = true;
    this.emit("close");
  }
  up() {
    this.connected = true;
    this.emit("connect");
  }
}

const ok = (expiresAt = 2e9): TokenAnswer => ({
  status: "ok",
  token: "t1",
  userId: "alice",
  prefix: "u/alice/",
  url: "ws://x/mqtt",
  expiresAt,
});

function sink() {
  const got: string[] = [];
  const s: NetworkSink & { up?: boolean } = {
    setConnected: (v) => (s.up = v),
    deliver: (t, p) => got.push(`${t}=${typeof p === "string" ? p : dec(p)}`),
  };
  return { s, got };
}

describe("IotLink", () => {
  it("without a broker, the sketch and the page talk in this page", async () => {
    const link = new IotLink({
      fetchToken: async () => ({ status: "signed-out" }),
      connect: null!,
    });
    await link.ready;
    expect(link.state).toEqual({ mode: "local", reason: "signed-out" });
    const { s, got } = sink();
    const t = await link.attach(s);
    expect(s.up).toBe(true);
    t.subscribe("cmd");
    link.publish("cmd", "on");
    t.publish("status", enc("online"), true);
    expect(got).toEqual(["cmd=on"]);
    expect(link.log.map((m) => `${m.topic}=${m.text}`)).toEqual(["cmd=on", "status=online"]);
    t.close();
    expect(s.up).toBe(false);
  });

  it("falls back to the page when the token or the broker fails", async () => {
    const a = new IotLink({
      fetchToken: () => Promise.reject(new Error("x")),
      connect: null!,
    });
    await a.ready;
    expect(a.state).toMatchObject({ mode: "local", reason: "error" });
    const b = new IotLink({
      fetchToken: async () => ok(),
      connect: () => Promise.reject(new Error("refused")),
    });
    await b.ready;
    expect(b.state).toMatchObject({ mode: "local", reason: "error", message: "refused" });
  });

  it("with a broker, the sketch gets its own client and the page sees the whole space", async () => {
    const hub = new Hub();
    const opened: { url: string; password: string }[] = [];
    const link = new IotLink({
      fetchToken: async () => ok(),
      connect: async (url, o) => {
        opened.push({ url, password: o.password });
        return new FakeClient(hub);
      },
    });
    await link.ready;
    const page = hub.clients[0]!;
    page.up();
    expect(link.state).toMatchObject({ mode: "broker", connected: true, prefix: "u/alice/" });
    expect(page.subs).toEqual(["u/alice/#"]);

    const { s, got } = sink();
    const t = await link.attach(s);
    const sketch = hub.clients[1]!;
    expect(s.up).toBe(false);
    sketch.up();
    expect(s.up).toBe(true);
    t.subscribe("cmd");
    expect(sketch.subs).toEqual(["u/alice/cmd"]);

    t.publish("garden/moisture", enc("41"), false);
    link.publish("cmd", "water");
    expect(got).toEqual(["cmd=water"]);
    expect(link.log.map((m) => `${m.topic}=${m.text}`)).toEqual([
      "garden/moisture=41",
      "cmd=water",
    ]);
    expect(opened).toEqual([
      { url: "ws://x/mqtt", password: "t1" },
      { url: "ws://x/mqtt", password: "t1" },
    ]);
    // A refused token emits "error"; a listener keeps it from throwing.
    expect(() => sketch.emit("error", new Error("Not authorized"))).not.toThrow();
    t.close();
    expect(sketch.ended).toBe(true);
    link.close();
    expect(page.ended).toBe(true);
  });

  it("refreshes a token that is about to expire before reconnecting", async () => {
    const hub = new Hub();
    let n = 0;
    const link = new IotLink({
      fetchToken: async () => ({ ...ok(1000 + 60), token: `t${++n}` }),
      connect: async () => new FakeClient(hub),
      now: () => 1000_000,
    });
    await link.ready;
    const page = hub.clients[0]!;
    page.emit("close");
    await new Promise((r) => setTimeout(r, 0));
    expect(page.options.password).toBe("t2");
  });
});
