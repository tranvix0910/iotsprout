/**
 * Blink and Serial through the real ESP32 compiler and the real esp32-sim container.
 * Skipped unless both are running:
 *   ESP32_COMPILER_URL=http://127.0.0.1:8050 ESP32_SIM_URL=ws://127.0.0.1:8060/session pnpm test
 */
import { describe, expect, it } from "vitest";
import { Esp32Client, type Esp32Events } from "./Esp32Client";

const COMPILER = process.env.ESP32_COMPILER_URL;
const SIM = process.env.ESP32_SIM_URL;

async function compile(code: string): Promise<string> {
  const r = await fetch(`${COMPILER}/compile`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, board: "esp32:esp32:esp32" }),
  });
  const body = (await r.json()) as { ok: boolean; flash: string; log: string };
  if (!body.ok) throw new Error(body.log);
  return body.flash;
}

function until(check: () => boolean, timeoutMs = 20_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () =>
      check()
        ? resolve()
        : Date.now() - t0 > timeoutMs
          ? reject(new Error("timed out"))
          : setTimeout(tick, 20);
    tick();
  });
}

describe.skipIf(!COMPILER || !SIM)("Esp32Client against esp32-sim", () => {
  it("runs Blink and reports GPIO2 every 500 ms", { timeout: 120_000 }, async () => {
    const flash = await compile(
      "void setup() { pinMode(2, OUTPUT); }\n" +
        "void loop() { digitalWrite(2, HIGH); delay(500); digitalWrite(2, LOW); delay(500); }\n",
    );
    const pins: { high: boolean; ms: number }[] = [];
    const client = Esp32Client.connect(SIM!, {
      onPins: (c) => pins.push(...c.filter((p) => p.pin === "GPIO2")),
    });
    await client.load(flash);
    await until(() => pins.length >= 5);
    client.dispose();
    expect(pins.slice(0, 5).map((p) => p.high)).toEqual([false, true, false, true, false]);
    const gaps = pins.slice(2, 5).map((p, i) => p.ms - pins[i + 1]!.ms);
    for (const g of gaps) expect(g).toBeGreaterThanOrEqual(495);
    for (const g of gaps) expect(g).toBeLessThanOrEqual(520);
  });

  it("echoes serial input", { timeout: 120_000 }, async () => {
    const flash = await compile(
      'void setup() { Serial.begin(115200); Serial.println("ready"); }\n' +
        "void loop() { if (Serial.available()) Serial.write(Serial.read()); }\n",
    );
    let serial = "";
    const status: Parameters<NonNullable<Esp32Events["onStatus"]>>[0][] = [];
    const client = Esp32Client.connect(SIM!, {
      onSerial: (t) => (serial += t),
      onStatus: (s) => status.push(s),
    });
    await client.load(flash);
    await until(() => serial.includes("ready"));
    client.writeSerial("ping\n");
    await until(() => serial.includes("ready\r\nping"));
    await until(() => status.some((s) => s.running && s.simulatedMs > 0));
    client.dispose();
  });
});
