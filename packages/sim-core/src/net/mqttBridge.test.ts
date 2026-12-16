import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import type { NetworkModule, NetworkTransport } from "./NetworkModule";
import { type MqttClientLike, bridgeMqtt, mqttTransport } from "./mqttBridge";

class FakeClient extends EventEmitter implements MqttClientLike<Uint8Array> {
  connected = false;
  published: [string, string, boolean][] = [];
  subs: string[] = [];
  unsubs: string[] = [];
  publish(topic: string, payload: Uint8Array, opts: { retain: boolean }) {
    this.published.push([topic, new TextDecoder().decode(payload), opts.retain]);
  }
  subscribe(f: string) {
    this.subs.push(f);
  }
  unsubscribe(f: string) {
    this.unsubs.push(f);
  }
}

const enc = (s: string) => new TextEncoder().encode(s);
const id = (b: Uint8Array) => b;

// Reaches the transport the module was built with, the way the sketch would.
function transport(net: NetworkModule) {
  return (net as unknown as { transport: NetworkTransport }).transport;
}

describe("bridgeMqtt", () => {
  it("prefixes topics with the user's space", () => {
    const c = new FakeClient();
    const t = transport(bridgeMqtt(c, "alice", id));
    t.publish("led", enc("on"), true);
    t.subscribe("cmd/#");
    t.unsubscribe("cmd/#");
    expect(c.published).toEqual([["u/alice/led", "on", true]]);
    expect(c.subs).toEqual(["u/alice/cmd/#"]);
    expect(c.unsubs).toEqual(["u/alice/cmd/#"]);
  });

  it("does not publish to wildcard topics", () => {
    const c = new FakeClient();
    transport(bridgeMqtt(c, "alice", id)).publish("a/#", enc("x"), false);
    expect(c.published).toEqual([]);
  });

  it.each(["a#", "#/a", "a+/b", "+a"])("ignores the malformed filter %j", (f) => {
    const c = new FakeClient();
    transport(bridgeMqtt(c, "alice", id)).subscribe(f);
    c.emit("connect");
    expect(c.subs).toEqual([]);
  });

  it.each(["+", "a/+/b", "a/#", "#"])("accepts the filter %j", (f) => {
    const c = new FakeClient();
    transport(bridgeMqtt(c, "alice", id)).subscribe(f);
    expect(c.subs).toEqual([`u/alice/${f}`]);
  });

  it("tracks the connection and resubscribes after a reconnect", () => {
    const c = new FakeClient();
    const net = bridgeMqtt(c, "alice", id);
    transport(net).subscribe("cmd");
    expect(net.connected).toBe(false);
    c.emit("connect");
    expect(net.connected).toBe(true);
    expect(c.subs).toEqual(["u/alice/cmd", "u/alice/cmd"]);
    c.emit("close");
    expect(net.connected).toBe(false);
  });

  it("delivers only the user's messages, with the prefix stripped", () => {
    const c = new FakeClient();
    const net = bridgeMqtt(c, "alice", id);
    transport(net).subscribe("cmd");
    c.emit("message", "u/alice/cmd", enc("hi"));
    c.emit("message", "u/alice/other", enc("not subscribed"));
    c.emit("message", "u/bob/cmd", enc("no"));
    net.connect(true);
    net.write(0x10);
    net.stop();
    net.connect(false);
    expect([net.read(), net.read()]).toEqual([2, "cmd\0hi".length]);
  });

  it.each(["", "a/b", "+", "#"])("refuses user id %j", (u) => {
    expect(() => bridgeMqtt(new FakeClient(), u, id)).toThrow(/Invalid user id/);
  });

  it("mqttTransport closes cleanly: unsubscribes and stops delivering", () => {
    const c = new FakeClient();
    const got: string[] = [];
    let up = false;
    const t = mqttTransport(c, "alice", id, {
      setConnected: (v) => (up = v),
      deliver: (topic) => got.push(topic),
    });
    t.subscribe("cmd");
    t.subscribe("cmd");
    c.emit("connect");
    c.emit("message", "u/alice/cmd", enc("x"));
    t.close();
    c.emit("message", "u/alice/cmd", enc("y"));
    expect(up).toBe(true);
    expect(got).toEqual(["cmd"]);
    expect(c.subs).toEqual(["u/alice/cmd", "u/alice/cmd"]);
    expect(c.unsubs).toEqual(["u/alice/cmd"]);
    expect(c.listenerCount("message")).toBe(0);
  });
});
