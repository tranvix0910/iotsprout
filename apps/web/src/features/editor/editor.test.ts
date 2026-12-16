import { describe, expect, it } from "vitest";
import { ARDUINO_API, ARDUINO_WORDS, completionsFor } from "./arduino";
import { clientAddress, proxyCompile } from "./compileProxy";
import { toMarkers } from "./problems";

describe("Arduino autocomplete", () => {
  it("offers the core API at the top level, without Serial members", () => {
    const names = completionsFor("  dig").map((c) => c.label);
    for (const n of ["pinMode", "digitalWrite", "digitalRead", "analogRead", "delay", "millis"])
      expect(names).toContain(n);
    expect(names).not.toContain("Serial.println");
  });

  it("offers Serial methods after 'Serial.' without repeating the prefix", () => {
    const items = completionsFor("  Serial.pr");
    expect(items.map((c) => c.label)).toEqual(
      expect.arrayContaining(["begin", "print", "println", "available", "read"]),
    );
    expect(items.find((c) => c.label === "println")?.insert).toBe("println(${1:value})");
  });

  it("inserts functions as snippets with a tab stop per parameter", () => {
    expect(ARDUINO_API.find((e) => e.name === "pinMode")?.insert).toBe(
      "pinMode(${1:pin}, ${2:mode})",
    );
  });

  it("highlights Arduino names, with no duplicates", () => {
    expect(ARDUINO_WORDS.functions).toContain("digitalWrite");
    expect(ARDUINO_WORDS.constants).toEqual(expect.arrayContaining(["HIGH", "LED_BUILTIN"]));
    const names = ARDUINO_API.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("compiler problems as editor markers", () => {
  const code = "void setup() {\n  pinMod(13, OUTPUT);\n}\n";

  it("underlines the word at the reported line and column", () => {
    const [m] = toMarkers(
      [
        {
          file: "sketch.ino",
          line: 2,
          column: 3,
          severity: "error",
          message: "'pinMod' was not declared",
        },
      ],
      code,
    );
    expect(m).toMatchObject({
      startLineNumber: 2,
      startColumn: 3,
      endColumn: 9,
      severity: "error",
    });
  });

  it("covers to the end of the line when the column is past the text", () => {
    const [m] = toMarkers(
      [{ file: "sketch.ino", line: 3, column: 2, severity: "error", message: "expected ';'" }],
      code,
    );
    expect(m).toMatchObject({ startLineNumber: 3, startColumn: 2, endColumn: 3 });
  });

  it("skips problems in other files or on lines that do not exist", () => {
    expect(
      toMarkers(
        [
          { file: "Servo.h", line: 1, column: 1, severity: "error", message: "x" },
          { file: "sketch.ino", line: 99, column: 1, severity: "error", message: "x" },
        ],
        code,
      ),
    ).toEqual([]);
  });

  it("keeps warnings as warnings", () => {
    const [m] = toMarkers(
      [{ file: "sketch.ino", line: 1, column: 1, severity: "warning", message: "unused" }],
      code,
    );
    expect(m?.severity).toBe("warning");
  });
});

describe("compile proxy", () => {
  const req = (body: unknown) =>
    new Request("http://localhost/api/compile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  const upstream = (status: number, body: unknown) => async () =>
    new Response(JSON.stringify(body), { status });

  it("answers 503 when COMPILER_URL is not set", async () => {
    const res = await proxyCompile(req({ code: "" }), undefined);
    expect(res.status).toBe(503);
    expect((await res.json()).message).toMatch(/COMPILER_URL/);
  });

  it("rejects bad input before calling the compiler", async () => {
    let called = false;
    const spy = async () => ((called = true), new Response("{}"));
    expect((await proxyCompile(req("not json"), "http://c", spy)).status).toBe(400);
    expect((await proxyCompile(req({ code: 1 }), "http://c", spy)).status).toBe(400);
    expect((await proxyCompile(req({ code: "x".repeat(70_000) }), "http://c", spy)).status).toBe(
      413,
    );
    // A huge body is refused without parsing it, even without a content-length header.
    const huge = new Request("http://x/api/compile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: new ReadableStream({
        pull(c) {
          c.enqueue(new Uint8Array(64 * 1024));
        },
      }),
      duplex: "half",
    } as RequestInit);
    expect((await proxyCompile(huge, "http://c", spy)).status).toBe(413);
    expect(called).toBe(false);
  });

  it("maps the project board to its FQBN and rejects anything else", async () => {
    const sent: unknown[] = [];
    const spy = async (_: string | URL | Request, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ ok: true, bin: "AAEC", log: "", errors: [] }));
    };
    const pico = await proxyCompile(
      req({ code: "x", board: "nano-rp2040-connect" }),
      "http://c",
      spy,
    );
    expect(sent[0]).toEqual({ code: "x", board: "rp2040:rp2040:arduino_nano_connect" });
    expect(await pico.json()).toMatchObject({ ok: true, bin: "AAEC" });
    await proxyCompile(req({ code: "x", board: "arduino-mega" }), "http://c", spy);
    expect(sent[1]).toEqual({ code: "x", board: "arduino:avr:mega" });
    await proxyCompile(req({ code: "x", board: "arduino-leonardo" }), "http://c", spy);
    expect(sent[2]).toEqual({ code: "x", board: "arduino:avr:leonardo" });
    await proxyCompile(req({ code: "x", board: "franzininho" }), "http://c", spy);
    expect(sent[3]).toEqual({ code: "x", board: "ATTinyCore:avr:attinyx5:chip=85,clock=16pll" });
    for (const bad of ["evil", "arduino:avr:uno", 3, null])
      expect((await proxyCompile(req({ code: "x", board: bad }), "http://c", spy)).status).toBe(
        400,
      );
    expect(sent).toHaveLength(4);
  });

  it("forwards only the code, for the Uno by default", async () => {
    let sent: { url: string; body: unknown } | undefined;
    const spy = async (url: string | URL | Request, init?: RequestInit) => {
      sent = { url: String(url), body: JSON.parse(String(init?.body)) };
      return new Response(JSON.stringify({ ok: true, hex: ":00000001FF", log: "", errors: [] }));
    };
    const res = await proxyCompile(req({ code: "x" }), "http://c:8000", spy);
    expect(sent).toEqual({
      url: "http://c:8000/compile",
      body: { code: "x", board: "arduino:avr:uno" },
    });
    expect(await res.json()).toEqual({
      ok: true,
      hex: ":00000001FF",
      log: "",
      errors: [],
      cached: false,
    });
  });

  it("sends ESP32 boards to the ESP32 compiler and returns its flash image as the firmware", async () => {
    let url = "";
    const spy = async (u: string | URL | Request) => {
      url = String(u);
      return new Response(JSON.stringify({ ok: true, flash: "6QAB", log: "", errors: [] }));
    };
    const off = await proxyCompile(req({ code: "x", board: "esp32-devkit-v1" }), "http://c", spy);
    expect(off.status).toBe(503);
    expect((await off.json()).message).toMatch(/ESP32_COMPILER_URL/);
    const res = await proxyCompile(
      req({ code: "x", board: "esp32-devkit-v1" }),
      { avr: "http://c", esp32: "http://e" },
      spy,
    );
    expect(url).toBe("http://e/compile");
    expect(await res.json()).toMatchObject({ ok: true, flash: "6QAB" });
  });

  it("passes compile errors through", async () => {
    const errors = [{ file: "sketch.ino", line: 1, column: 1, severity: "error", message: "x" }];
    const res = await proxyCompile(
      req({ code: "x" }),
      "http://c",
      upstream(200, { ok: false, hex: null, log: "log", errors }),
    );
    expect(await res.json()).toEqual({ ok: false, log: "log", errors });
  });

  it("refuses bodies that are not JSON, as a cross-site form would send", async () => {
    let called = false;
    const spy = async () => ((called = true), new Response("{}"));
    const form = new Request("http://localhost/api/compile", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ code: "x" }),
    });
    expect((await proxyCompile(form, "http://c", spy)).status).toBe(415);
    expect(called).toBe(false);
  });

  it("keeps the compiler's own error details on the server", async () => {
    const res = await proxyCompile(
      req({ code: "x" }),
      "http://c",
      upstream(400, { detail: "Unsupported board: /srv/internal/path" }),
    );
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toMatch(/srv|Unsupported/);
  });

  it("keeps the compiler's rate-limit message and status", async () => {
    const res = await proxyCompile(
      req({ code: "x" }),
      "http://c",
      upstream(429, { detail: "Too many compiles. Wait a minute and try again." }),
    );
    expect(res.status).toBe(429);
    expect((await res.json()).message).toMatch(/Too many/);
  });

  it("reports compiler failures, but not rate limits or a busy compiler", async () => {
    const reported: string[] = [];
    const report = (m: string) => reported.push(m);
    const call = (status: number) =>
      proxyCompile(req({ code: "x" }), "http://c", upstream(status, {}), report);
    await call(429);
    await call(503);
    expect(reported).toEqual([]);
    expect((await call(500)).status).toBe(502);
    const down = async () => {
      throw new Error("ECONNREFUSED");
    };
    await proxyCompile(req({ code: "x" }), "http://c", down, report);
    expect(reported).toEqual([
      "Compiler failed with HTTP 500",
      "Compiler unreachable: ECONNREFUSED",
    ]);
  });

  it("tells the compiler which visitor is compiling, ignoring forged addresses", async () => {
    let sentFor: string | null | undefined;
    const spy = async (_: string | URL | Request, init?: RequestInit) => {
      sentFor = new Headers(init?.headers).get("x-forwarded-for");
      return new Response(JSON.stringify({ ok: true, hex: ":00000001FF", log: "", errors: [] }));
    };
    const forged = new Request("http://localhost/api/compile", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "1.1.1.1, 203.0.113.7" },
      body: JSON.stringify({ code: "x" }),
    });
    await proxyCompile(forged, "http://c", spy);
    expect(sentFor).toBe("203.0.113.7");
    const h = (headers: Record<string, string>) => new Request("http://x", { headers });
    expect(clientAddress(h({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientAddress(h({}))).toBe("unknown");
  });

  it("answers 502 when the compiler cannot be reached", async () => {
    const down = async () => {
      throw new TypeError("fetch failed");
    };
    expect((await proxyCompile(req({ code: "x" }), "http://c", down)).status).toBe(502);
  });
});

describe("ESP32 session URL", () => {
  it("is off unless both the simulator and its compiler are configured", async () => {
    const { esp32Session } = await import("./esp32");
    expect(esp32Session({})).toEqual({ url: null });
    expect(esp32Session({ ESP32_SIM_URL: "ws://sim:8090" })).toEqual({ url: null });
    expect(esp32Session({ ESP32_SIM_URL: "http://sim", ESP32_COMPILER_URL: "http://c" })).toEqual({
      url: null,
    });
    expect(
      esp32Session({ ESP32_SIM_URL: "wss://sim.example.org", ESP32_COMPILER_URL: "http://c" }),
    ).toEqual({ url: "wss://sim.example.org/session" });
    // Behind Caddy the service lives under /esp32 (deploy/Caddyfile); the prefix must stay.
    expect(
      esp32Session({ ESP32_SIM_URL: "wss://iotsprout.example/esp32", ESP32_COMPILER_URL: "c" }),
    ).toEqual({ url: "wss://iotsprout.example/esp32/session" });
  });

  it("signs a 60 s ticket when ESP32_SESSION_SECRET is set", async () => {
    const { createHmac } = await import("node:crypto");
    const { esp32Session } = await import("./esp32");
    const env = {
      ESP32_SIM_URL: "wss://sim.example.org",
      ESP32_COMPILER_URL: "http://c",
      ESP32_SESSION_SECRET: "s".repeat(32),
    };
    const { url } = esp32Session(env, 1_000_000_000);
    const ticket = new URL(url!).searchParams.get("ticket")!;
    const mac = createHmac("sha256", "s".repeat(32)).update("1000060").digest("hex");
    expect(ticket).toBe(`1000060.${mac}`);
  });
});
