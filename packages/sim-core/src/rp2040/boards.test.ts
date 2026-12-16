import { describe, expect, it } from "vitest";
import { collectPicoSerial, runPicoFixture } from "./fixture";

// Real arduino-cli output for rp2040:rp2040:rpipicow and arduino_nano_connect.
const edges = (runner: ReturnType<typeof runPicoFixture>, pin: string) => {
  const at: number[] = [];
  runner.onPin((p) => p === pin && at.push(runner.millis));
  return at;
};

describe("Pico W", () => {
  it("Blink drives GP25: the core sees no WiFi chip and uses the Pico's LED pin", () => {
    const runner = runPicoFixture("blink", "picow");
    const at = edges(runner, "GP25");
    runner.runFor(1000);
    expect(at.length).toBeGreaterThanOrEqual(9);
    for (const [a, b] of at.slice(1).map((t, i) => [at[i]!, t] as const))
      expect(Math.abs(b - a - 100)).toBeLessThan(1);
  });

  it("Serial over USB prints and echoes", { timeout: 30_000 }, () => {
    const runner = runPicoFixture("serial_hello", "picow");
    const out = collectPicoSerial(runner);
    runner.runFor(300);
    runner.writeSerial("ab");
    runner.runFor(50);
    expect(out()).toBe("Hello, Pico W!\r\nAB");
  });
});

describe("Nano RP2040 Connect", () => {
  it("Blink drives D13, which is GPIO6", () => {
    const runner = runPicoFixture("blink", "nanoconnect");
    const at = edges(runner, "GP6");
    runner.runFor(1000);
    expect(at.length).toBeGreaterThanOrEqual(9);
  });

  it(
    "Serial, a pulled-up input on D2 (GPIO25) copied to D3 (GPIO15), and A0 (GPIO26)",
    { timeout: 30_000 },
    () => {
      const runner = runPicoFixture("serial_hello", "nanoconnect");
      const out = collectPicoSerial(runner);
      runner.runFor(300);
      expect(out()).toBe("Hello, Nano RP2040!\r\n");
      expect(runner.readPin("GP15")).toBe(true);
      expect(runner.pinModes().pullups).toContain("GP25");
      runner.setPin("GP25", false);
      runner.setAnalog("GP26", 1.65);
      runner.writeSerial("?");
      runner.runFor(50);
      expect(runner.readPin("GP15")).toBe(false);
      expect(Math.abs(Number(out().split("\r\n")[1]) - 512)).toBeLessThanOrEqual(2);
    },
  );
});
