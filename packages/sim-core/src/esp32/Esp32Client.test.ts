import { describe, expect, it, vi } from "vitest";
import { Esp32Client, type SocketLike } from "./Esp32Client";

function fakeSocket() {
  const sent: unknown[] = [];
  const listeners: Record<string, ((e: unknown) => void)[]> = {};
  const socket = {
    readyState: 1,
    send: (data: string) => sent.push(JSON.parse(data)),
    close: vi.fn(),
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] ??= []).push(fn),
  };
  const emit = (type: string, e: unknown = {}) => listeners[type]?.forEach((fn) => fn(e));
  return {
    sent,
    socket: socket as unknown as SocketLike & { readyState: number },
    reply: (msg: object) => emit("message", { data: JSON.stringify(msg) }),
    emit,
  };
}

describe("Esp32Client", () => {
  it("loads a flash image and resolves when the service confirms", async () => {
    const s = fakeSocket();
    const client = new Esp32Client(s.socket);
    const loading = client.load("6Q==", "esp32:esp32:esp32c3");
    await Promise.resolve();
    s.reply({ type: "loaded" });
    await expect(loading).resolves.toBeUndefined();
    expect(s.sent[0]).toEqual({ type: "load", board: "esp32:esp32:esp32c3", flash: "6Q==" });
    client.dispose();
  });

  it("rejects load on a service error or a closed socket", async () => {
    const s = fakeSocket();
    const client = new Esp32Client(s.socket);
    const bad = client.load("x");
    await Promise.resolve();
    s.reply({ type: "error", message: "The flash image is not valid base64." });
    await expect(bad).rejects.toThrow(/base64/);
    const closed = client.load("x");
    await Promise.resolve();
    s.emit("close");
    await expect(closed).rejects.toThrow(/closed/);
  });

  it("waits for the socket to open before loading", async () => {
    const s = fakeSocket();
    s.socket.readyState = 0;
    const client = new Esp32Client(s.socket);
    const loading = client.load("6Q==");
    await Promise.resolve();
    expect(s.sent).toEqual([]);
    s.socket.readyState = 1;
    s.emit("open");
    await vi.waitFor(() => expect(s.sent).toHaveLength(1));
    s.reply({ type: "loaded" });
    await loading;
    client.dispose();
  });

  it("forwards events in the SimulatorClient shape and sends commands", () => {
    const s = fakeSocket();
    const got: unknown[] = [];
    const client = new Esp32Client(s.socket, {
      onPins: (c) => got.push(["pins", c]),
      onSerial: (t) => got.push(["serial", t]),
      onStatus: (st) => got.push(["status", st]),
      onPwm: (p) => got.push(["pwm", p]),
      onTone: (t) => got.push(["tone", t]),
      onError: (m) => got.push(["error", m]),
      onEnded: (r) => got.push(["ended", r]),
    });
    s.reply({ type: "pins", changes: [{ pin: "GPIO2", high: true, ms: 500 }] });
    s.reply({ type: "serial", text: "hi" });
    s.reply({ type: "status", running: true, simulatedMs: 1000, speed: 0.97 });
    s.reply({ type: "pwm", pin: "GPIO5", duty: 0.5, freqHz: 1000, ms: 3 });
    s.reply({ type: "tone", pin: "GPIO18", freqHz: 440, durationMs: 0, ms: 4 });
    s.reply({ type: "error", message: "Unknown pin: GPIO99" });
    s.reply({ type: "ended", reason: "limit" });
    client.setPin("GPIO4", false);
    client.releasePin("GPIO4");
    client.setAnalog("GPIO34", 1.65);
    client.writeSerial("x\n");
    client.pause();
    client.resume();
    client.reset();
    expect(got).toEqual([
      ["pins", [{ pin: "GPIO2", high: true, ms: 500 }]],
      ["serial", "hi"],
      ["status", { running: true, simulatedMs: 1000, speed: 0.97 }],
      ["pwm", { pin: "GPIO5", duty: 0.5, freqHz: 1000, ms: 3 }],
      ["tone", { pin: "GPIO18", freqHz: 440, durationMs: 0, ms: 4 }],
      ["error", "Unknown pin: GPIO99"],
      ["ended", "limit"],
    ]);
    expect(s.sent).toEqual([
      { type: "setPin", pin: "GPIO4", high: false },
      { type: "releasePin", pin: "GPIO4" },
      { type: "setAnalog", pin: "GPIO34", volts: 1.65 },
      { type: "serialIn", text: "x\n" },
      { type: "pause" },
      { type: "resume" },
      { type: "reset" },
    ]);
    client.dispose();
    expect(s.socket.close).toHaveBeenCalled();
  });

  it("sends a keep-alive status request", () => {
    vi.useFakeTimers();
    const s = fakeSocket();
    const client = new Esp32Client(s.socket);
    vi.advanceTimersByTime(30_000);
    expect(s.sent).toEqual([{ type: "status" }]);
    client.dispose();
    vi.advanceTimersByTime(60_000);
    expect(s.sent).toHaveLength(1);
    vi.useRealTimers();
  });
});
