import { describe, expect, it } from "vitest";
import { LoopbackNetwork } from "./LoopbackNetwork";
import { NetworkMux } from "./NetworkMux";

const enc = (s: string) => new TextEncoder().encode(s);

describe("NetworkMux", () => {
  it("gives each sketch only the topics it subscribed to, and lets sketches hear each other", () => {
    const loop = new LoopbackNetwork();
    const mux = new NetworkMux(loop);
    const a = mux.module(),
      b = mux.module();
    loop.attach(mux);
    expect(a.connected && b.connected).toBe(true);
    const got: string[][] = [[], []];
    for (const [i, m] of [a, b].entries()) {
      const deliver = m.deliver.bind(m);
      m.deliver = (t, p) => {
        got[i]!.push(`${t}=${typeof p === "string" ? p : new TextDecoder().decode(p)}`);
        deliver(t, p);
      };
    }
    // Sketch A subscribes to the leader's state, sketch B to a command topic, through the
    // modules' transports (what the I2C commands do).
    (a as unknown as { transport: { subscribe(f: string): void } }).transport.subscribe("car/0/#");
    (b as unknown as { transport: { subscribe(f: string): void } }).transport.subscribe("cmd");
    (b as unknown as { transport: { subscribe(f: string): void } }).transport.subscribe("car/0/#");
    expect([...loop.subscriptions].sort()).toEqual(["car/0/#", "cmd"]);
    (
      a as unknown as { transport: { publish(t: string, p: Uint8Array, r: boolean): void } }
    ).transport.publish("car/0/speed", enc("12"), false);
    loop.send("cmd", "go");
    expect(got[0]).toEqual(["car/0/speed=12"]);
    expect(got[1]).toEqual(["car/0/speed=12", "cmd=go"]);
    // The upstream keeps a filter while any sketch still wants it.
    (a as unknown as { transport: { unsubscribe(f: string): void } }).transport.unsubscribe(
      "car/0/#",
    );
    expect(loop.subscriptions.has("car/0/#")).toBe(true);
    (b as unknown as { transport: { unsubscribe(f: string): void } }).transport.unsubscribe(
      "car/0/#",
    );
    expect(loop.subscriptions.has("car/0/#")).toBe(false);
  });
});
