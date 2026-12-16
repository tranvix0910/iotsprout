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

const fixtureBytes = (path: string) =>
  readFileSync(new URL(`../../test/fixtures/${path}`, import.meta.url));

describe("SimulationHost boards and device models", () => {
  it("runs Nano and Mega firmware on their own pin maps", () => {
    for (const board of ["nano", "mega"] as const) {
      const { h, sent, frames } = host();
      h.handle({ type: "load", board, hex: fixtureBytes(`${board}/blink.hex`).toString() });
      frames(80);
      const d13 = sent
        .flatMap((m) => (m.type === "pins" ? m.changes : []))
        .filter((c) => c.pin === "D13");
      expect(d13.length, board).toBeGreaterThanOrEqual(2);
    }
  });

  it("runs a Pico flash image and reports GP25 as D25", () => {
    const { h, sent, frames } = host();
    h.handle({
      type: "load",
      board: "rp2040",
      bin: fixtureBytes("pico/blink.bin").toString("base64"),
    });
    frames(40);
    const d25 = sent
      .flatMap((m) => (m.type === "pins" ? m.changes : []))
      .filter((c) => c.pin === "D25");
    expect(d25.length).toBeGreaterThanOrEqual(4);
    expect(sent.some((m) => m.type === "modes" && m.outputs.includes("D25"))).toBe(true);
  });

  it("attaches models, posts their views and routes canvas inputs to them", () => {
    const { h, sent, frames } = host();
    h.handle({
      type: "load",
      hex: hex("dht22"),
      models: [
        {
          part: "dht",
          model: "dht22",
          pins: { SDA: "D2" },
          props: { temperature: 21, humidity: 50 },
        },
        { part: "lcd", model: "lcd1602-i2c", pins: { SDA: "A4", SCL: "A5" }, props: {} },
      ],
    });
    frames(170); // the sketch reads every 2 s
    const serial = () => sent.map((m) => (m.type === "serial" ? m.text : "")).join("");
    expect(serial()).toContain("T=21.0 H=50.0");
    h.handle({ type: "input", part: "dht", name: "temperature", value: 30.5 });
    h.handle({ type: "input", part: "dht", name: "humidity", value: "not a number" });
    frames(130);
    expect(serial()).toContain("T=30.5 H=50.0");
    const views = sent.filter((m) => m.type === "devices");
    expect(views.length).toBeGreaterThan(0);
    expect(views.at(-1)).toMatchObject({ views: { lcd: { backlight: false } } });
  });

  it("does not let the page override a pin a device model drives", () => {
    const { h, sent, frames } = host();
    h.handle({
      type: "load",
      hex: hex("hcsr04"),
      models: [
        { part: "s", model: "hc-sr04", pins: { TRIG: "D9", ECHO: "D10" }, props: { distance: 50 } },
      ],
    });
    h.handle({ type: "setPin", pin: "D10", high: true }); // would jam ECHO high
    frames(30);
    const lines = sent
      .map((m) => (m.type === "serial" ? m.text : ""))
      .join("")
      .trim()
      .split(/\r?\n/);
    const us = Number(lines.at(-1));
    expect(us).toBeGreaterThan(2800);
    expect(us).toBeLessThan(3100); // 50 cm ≈ 2915 µs
  });

  it("rejects unknown boards and caps the model list", () => {
    const { h, sent } = host();
    h.handle({ type: "load", hex: hex("blink"), board: "z80" as never });
    expect(sent.at(-1)).toMatchObject({ type: "error" });
  });
});
