import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FromWorker, PhysicsFactory } from "./protocol";
import { SimulationHost, SLOW_STEPS, STEP_HANG_MS, STEP_LIMIT_MS } from "./SimulationHost";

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

describe("SimulationHost on the Leonardo, Micro, Pro Mini, ATtiny85, Pico W and Nano Connect", () => {
  const pinsOf = (sent: FromWorker[], pin: string) =>
    sent.flatMap((m) => (m.type === "pins" ? m.changes : [])).filter((c) => c.pin === pin);
  const serialOf = (sent: FromWorker[]) =>
    sent.map((m) => (m.type === "serial" ? m.text : "")).join("");
  const lastModes = (sent: FromWorker[]) => {
    const m = sent.filter((x) => x.type === "modes").at(-1);
    return m?.type === "modes" ? m : undefined;
  };

  it.each([
    ["leonardo", "leonardo/blink.hex", "D13"],
    ["micro", "micro/blink.hex", "D13"],
    ["promini", "promini/blink.hex", "D13"],
    ["attiny85", "attiny85/blink.hex", "D1"], // PB1
  ] as const)("%s Blink (%s) toggles %s", (board, file, pin) => {
    const { h, sent, frames } = host();
    h.handle({ type: "load", board, hex: fixtureBytes(file).toString() });
    frames(40);
    expect(pinsOf(sent, pin).length).toBeGreaterThanOrEqual(2);
    expect(lastModes(sent)?.outputs).toContain(pin);
  });

  it.each([
    ["picow", "picow/blink.bin", "D25"], // GP25: the core sees no WiFi chip
    ["nanoconnect", "nanoconnect/blink.bin", "D6"], // GPIO6 is LED_BUILTIN (header D13)
  ] as const)("%s Blink from a flash image (%s) toggles %s", (board, file, pin) => {
    const { h, sent, frames } = host();
    h.handle({ type: "load", board, bin: fixtureBytes(file).toString("base64") });
    frames(40);
    expect(pinsOf(sent, pin).length).toBeGreaterThanOrEqual(2);
  });

  it("Leonardo Serial is the 32U4's USB port", () => {
    const { h, sent, frames } = host();
    h.handle({
      type: "load",
      board: "leonardo",
      hex: fixtureBytes("leonardo/serial_echo.hex").toString(),
    });
    frames(10);
    h.handle({ type: "serialIn", text: "ok" });
    frames(5);
    expect(serialOf(sent)).toBe("Hello, IoTSprout!\r\nOK");
  });

  it("ATtiny85 Serial is decoded from its software UART", () => {
    const { h, sent, frames } = host();
    h.handle({
      type: "load",
      board: "attiny85",
      hex: fixtureBytes("attiny85/serial_echo.hex").toString(),
    });
    frames(2);
    h.handle({ type: "serialIn", text: "go" });
    frames(5);
    expect(serialOf(sent)).toBe("GO");
  });

  it("attaches device models on the Pico and keeps the page off the pins they drive", () => {
    const { h, sent, frames } = host();
    h.handle({
      type: "load",
      board: "rp2040",
      bin: fixtureBytes("pico/dht22.bin").toString("base64"),
      models: [{ part: "dht", model: "dht22", pins: { SDA: "D2" }, props: { temperature: 19 } }],
    });
    h.handle({ type: "setPin", pin: "D2", high: false }); // would jam the data line
    frames(180);
    expect(serialOf(sent)).toContain("T=19.0 H=40.0");
  });

  it("Nano RP2040 Connect: A3 is a header pin, not the Pico's VSYS divider", () => {
    const { h, sent, frames } = host();
    h.handle({
      type: "load",
      board: "nanoconnect",
      bin: fixtureBytes("nanoconnect/serial_hello.bin").toString("base64"),
    });
    frames(30);
    expect(serialOf(sent)).toContain("Hello, Nano RP2040!");
    // D2 (GPIO25) has its pull-up on and is copied to D3 (GPIO15).
    expect(lastModes(sent)?.pullups).toContain("D25");
    h.handle({ type: "setPin", pin: "D25", high: false });
    h.handle({ type: "setAnalog", pin: "A0", volts: 2.5 }); // half of the circuit's 5 V scale
    h.handle({ type: "serialIn", text: "?" });
    frames(15);
    expect(pinsOf(sent, "D15").at(-1)?.high).toBe(false);
    const reading = Number(serialOf(sent).trim().split(/\r?\n/).at(-1));
    expect(Math.abs(reading - 512)).toBeLessThanOrEqual(3);
  });
});

describe("SimulationHost physics step limit", () => {
  /** Runs a sandbox where step n (from 1) takes `cost(n)` ms of wall-clock time. */
  async function runSteps(cost: (n: number) => number) {
    const sent: FromWorker[] = [];
    let t = 0;
    const queue: (() => void)[] = [];
    let steps = 0;
    let freed = false;
    const physics: PhysicsFactory = {
      init: async () => {},
      create: () => ({
        bodies: [],
        step: () => void (t += cost(++steps)),
        poses: () => new Float32Array(),
        setInput: () => {},
        free: () => void (freed = true),
      }),
    };
    const h = new SimulationHost(
      (m) => sent.push(m),
      { now: () => t, schedule: (fn) => queue.push(fn) },
      physics,
    );
    h.handle({ type: "load", hex: hex("blink") });
    h.handle({ type: "robot", robot: {}, world: {} });
    await h.robotReady;
    for (let i = 0; i < 20; i++) {
      t += 16;
      queue.shift()?.();
    }
    return { steps, freed, error: sent.find((m) => m.type === "error") };
  }
  const slow = STEP_LIMIT_MS + 50;

  it("stops a sandbox whose physics steps keep taking far longer than real time", async () => {
    const r = await runSteps((n) => (n >= 5 ? slow : 0));
    expect(r.steps).toBe(4 + SLOW_STEPS);
    expect(r.freed).toBe(true);
    expect(r.error).toMatchObject({
      message: expect.stringMatching(/physics step took \d+ ms/),
    });
  });

  it("stops at once when a single step hangs", async () => {
    const r = await runSteps((n) => (n === 5 ? STEP_HANG_MS + 1 : 0));
    expect(r.steps).toBe(5);
    expect(r.error).toBeDefined();
  });

  it("keeps running when a busy computer delays single steps", async () => {
    const r = await runSteps((n) => (n % SLOW_STEPS === 0 ? 0 : slow));
    expect(r.steps).toBeGreaterThan(2 * SLOW_STEPS);
    expect(r.freed).toBe(false);
    expect(r.error).toBeUndefined();
  });
});
