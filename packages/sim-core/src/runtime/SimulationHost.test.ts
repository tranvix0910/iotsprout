import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FromWorker } from "./protocol";
import { SimulationHost } from "./SimulationHost";

const hex = (name: string) =>
  readFileSync(new URL(`../../test/fixtures/${name}.hex`, import.meta.url), "utf8");

function host() {
  const sent: FromWorker[] = [];
  let t = 0;
  const queue: (() => void)[] = [];
  const h = new SimulationHost((m) => sent.push(m), {
    now: () => t,
    schedule: (fn) => queue.push(fn),
  });
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) {
      t += 16;
      queue.shift()?.();
    }
  };
  return { h, sent, frames };
}

describe("SimulationHost", () => {
  it("streams pin changes for Blink in batches", () => {
    const { h, sent, frames } = host();
    h.handle({ type: "load", hex: hex("blink") });
    frames(40); // ~640 ms
    const changes = sent.flatMap((m) => (m.type === "pins" ? m.changes : []));
    const d13 = changes.filter((c) => c.pin === "D13");
    expect(sent[0]).toEqual({ type: "loaded" });
    expect(d13.length).toBeGreaterThanOrEqual(5);
    expect(sent.filter((m) => m.type === "pins" && m.changes.length).length).toBeLessThan(
      d13.length + 1,
    );
  });

  it("round-trips serial input and output", () => {
    const { h, sent, frames } = host();
    h.handle({ type: "load", hex: hex("serial_echo") });
    frames(2);
    h.handle({ type: "serialIn", text: "ok" });
    frames(4);
    const text = sent.map((m) => (m.type === "serial" ? m.text : "")).join("");
    expect(text).toBe("OK");
  });

  it("pause stops time and reset restarts the sketch", () => {
    const { h, sent, frames } = host();
    h.handle({ type: "load", hex: hex("serial_hello") });
    frames(5);
    h.handle({ type: "pause" });
    const paused = sent.at(-1);
    expect(paused).toMatchObject({ type: "status", running: false });
    h.handle({ type: "reset" });
    h.handle({ type: "resume" });
    frames(5);
    const text = sent.map((m) => (m.type === "serial" ? m.text : "")).join("");
    expect(text).toBe("Hello, IoTSprout!\r\n".repeat(2));
  });

  it("reports pin modes when the sketch calls pinMode", () => {
    const { h, sent, frames } = host();
    h.handle({ type: "load", hex: hex("button") });
    frames(2);
    const modes = sent.filter((m) => m.type === "modes");
    expect(modes).toHaveLength(1);
    expect(modes[0]).toMatchObject({ outputs: ["D13"], pullups: ["D2"] });
  });

  it("posts the simulated time even when no pin changes", () => {
    const { h, sent, frames } = host();
    h.handle({ type: "load", hex: hex("serial_hello") });
    frames(20);
    const times = sent.flatMap((m) => (m.type === "pins" && !m.changes.length ? [m.ms] : []));
    expect(times.length).toBeGreaterThanOrEqual(3);
    expect(times.at(-1)).toBeGreaterThan(100);
  });

  it("reports errors instead of throwing", () => {
    const { h, sent } = host();
    h.handle({ type: "setPin", pin: "D2", high: true });
    h.handle({ type: "load", hex: "not hex" });
    expect(sent.map((m) => m.type)).toEqual(["error", "error"]);
  });

  it("carries a networked sketch's MQTT calls to the page and back", () => {
    const { h, sent, frames } = host();
    h.handle({ type: "netConnected", connected: true });
    h.handle({ type: "load", hex: hex("mqtt_echo"), network: true });
    frames(4);
    const ops = () => sent.flatMap((m) => (m.type === "net" ? [m] : []));
    expect(ops().map((m) => m.op)).toEqual(["subscribe", "publish"]);
    expect(ops()[1]).toMatchObject({ topic: "status", retain: true });
    h.handle({ type: "netDeliver", topic: "cmd", payload: new TextEncoder().encode("hi") });
    frames(4);
    const echo = ops().find((m) => m.op === "publish" && m.topic === "echo");
    expect(echo && new TextDecoder().decode((echo as { payload: Uint8Array }).payload)).toBe("hi");
  });

  it("a sketch waits while the page is offline, and has no module without network", () => {
    const { h, sent, frames } = host();
    h.handle({ type: "load", hex: hex("mqtt_echo"), network: true });
    frames(4);
    expect(sent.some((m) => m.type === "net")).toBe(false);
    h.handle({ type: "netConnected", connected: true });
    frames(4);
    expect(sent.some((m) => m.type === "net")).toBe(true);

    const other = host();
    other.h.handle({ type: "netConnected", connected: true });
    other.h.handle({ type: "load", hex: hex("mqtt_echo") });
    other.frames(4);
    const serial = other.sent.map((m) => (m.type === "serial" ? m.text : "")).join("");
    expect(serial).toContain("no network module");
  });
});

describe("SimulationHost on other boards", () => {
  const fixture = (path: string) => new URL(`../../test/fixtures/${path}`, import.meta.url);
  const pinsOf = (sent: FromWorker[], pin: string) =>
    sent.flatMap((m) => (m.type === "pins" ? m.changes : [])).filter((c) => c.pin === pin);
  const serialOf = (sent: FromWorker[]) =>
    sent.map((m) => (m.type === "serial" ? m.text : "")).join("");

  it.each([
    ["nano", "nano/blink.hex", "D13"],
    ["mega", "mega/blink.hex", "D13"],
    ["leonardo", "leonardo/blink.hex", "D13"],
    ["promini", "promini/blink.hex", "D13"],
    ["attiny85", "attiny85/blink.hex", "PB1"],
  ] as const)("%s Blink (%s) toggles %s", (board, file, pin) => {
    const { h, sent, frames } = host();
    h.handle({ type: "load", board, hex: readFileSync(fixture(file), "utf8") });
    frames(40);
    expect(pinsOf(sent, pin).length).toBeGreaterThanOrEqual(5);
    const modes = sent.filter((m) => m.type === "modes").at(-1);
    expect(modes && "outputs" in modes && modes.outputs).toContain(pin);
  });

  it.each([
    ["picow", "picow/blink.bin", "GP25"],
    ["nanoconnect", "nanoconnect/blink.bin", "GP6"],
  ] as const)("%s Blink from a base64 flash image (%s) toggles %s", (board, file, pin) => {
    const { h, sent, frames } = host();
    const b64 = readFileSync(fixture(file)).toString("base64");
    h.handle({ type: "load", board, hex: b64 });
    frames(40);
    expect(pinsOf(sent, pin).length).toBeGreaterThanOrEqual(5);
  });

  it("Leonardo serial goes over its USB port", () => {
    const { h, sent, frames } = host();
    h.handle({
      type: "load",
      board: "leonardo",
      hex: readFileSync(fixture("leonardo/serial_echo.hex"), "utf8"),
    });
    frames(10);
    h.handle({ type: "serialIn", text: "ok" });
    frames(5);
    expect(serialOf(sent)).toBe("Hello, IoTSprout!\r\nOK");
  });

  it("ATtiny85 serial is decoded from its software UART", () => {
    const { h, sent, frames } = host();
    h.handle({
      type: "load",
      board: "attiny85",
      hex: readFileSync(fixture("attiny85/serial_echo.hex"), "utf8"),
    });
    frames(2);
    h.handle({ type: "serialIn", text: "go" });
    frames(5);
    expect(serialOf(sent)).toBe("GO");
  });
});
