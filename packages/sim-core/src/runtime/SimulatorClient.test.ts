import { describe, expect, it } from "vitest";
import type { FromWorker, ToWorker } from "./protocol";
import { SimulatorClient } from "./SimulatorClient";

function fakeWorker() {
  const sent: ToWorker[] = [];
  let listener: ((e: MessageEvent<FromWorker>) => void) | undefined;
  return {
    sent,
    reply: (data: FromWorker) => listener?.({ data } as MessageEvent<FromWorker>),
    worker: {
      postMessage: (m: ToWorker) => sent.push(m),
      terminate: () => {},
      addEventListener: (_: string, fn: (e: MessageEvent<FromWorker>) => void) => (listener = fn),
    } as unknown as Worker,
  };
}

describe("SimulatorClient", () => {
  it("resolves load when the worker confirms", async () => {
    const w = fakeWorker();
    const client = new SimulatorClient(w.worker);
    const loading = client.load(":00000001FF");
    w.reply({ type: "loaded" });
    await expect(loading).resolves.toBeUndefined();
    expect(w.sent[0]).toEqual({ type: "load", hex: ":00000001FF", network: false });
  });

  it("rejects load on a worker error", async () => {
    const w = fakeWorker();
    const loading = new SimulatorClient(w.worker).load("bad");
    w.reply({ type: "error", message: "Invalid HEX line: bad" });
    await expect(loading).rejects.toThrow(/Invalid HEX/);
  });

  it("forwards events and sends commands", () => {
    const w = fakeWorker();
    const serial: string[] = [];
    const pins: string[] = [];
    const client = new SimulatorClient(w.worker, {
      onSerial: (t) => serial.push(t),
      onPins: (c, ms) => pins.push(...c.map((x) => `${x.pin}@${ms}`)),
      onModes: (m) => pins.push(`out:${m.outputs.join(",")}`),
    });
    w.reply({ type: "serial", text: "hi" });
    w.reply({ type: "pins", changes: [{ pin: "D13", high: true, ms: 1 }], ms: 2 });
    w.reply({ type: "modes", outputs: ["D13"], pullups: [] });
    client.setPin("D2", false);
    client.setAnalog("A0", 2.5);
    expect(serial).toEqual(["hi"]);
    expect(pins).toEqual(["D13@2", "out:D13"]);
    expect(w.sent).toEqual([
      { type: "setPin", pin: "D2", high: false },
      { type: "setAnalog", pin: "A0", volts: 2.5 },
    ]);
  });

  it("routes the sketch's network calls to the transport and the sink to the worker", () => {
    const w = fakeWorker();
    const client = new SimulatorClient(w.worker);
    const calls: string[] = [];
    void client.load("hex", {
      publish: (t, p, r) => calls.push(`pub ${t} ${p.length} ${r}`),
      subscribe: (f) => calls.push(`sub ${f}`),
      unsubscribe: (f) => calls.push(`unsub ${f}`),
    });
    w.reply({ type: "net", op: "subscribe", filter: "cmd" });
    w.reply({ type: "net", op: "publish", topic: "t", payload: new Uint8Array(2), retain: true });
    w.reply({ type: "net", op: "unsubscribe", filter: "cmd" });
    client.networkSink.setConnected(true);
    client.networkSink.deliver("cmd", "ok");
    expect(calls).toEqual(["sub cmd", "pub t 2 true", "unsub cmd"]);
    expect(w.sent.slice(1)).toEqual([
      { type: "netConnected", connected: true },
      { type: "netDeliver", topic: "cmd", payload: new TextEncoder().encode("ok") },
    ]);
    expect(w.sent[0]).toMatchObject({ network: true });
  });
});
