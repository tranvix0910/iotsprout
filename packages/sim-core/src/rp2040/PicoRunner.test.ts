import { describe, expect, it } from "vitest";
import { collectPicoSerial, runPicoFixture } from "./fixture";
import { PICO_PINS, PicoRunner } from "./PicoRunner";

// Fixtures in test/fixtures/pico are real arduino-cli output for rp2040:rp2040:rpipico
// (Arduino-Pico 6.5.0).
describe("Raspberry Pi Pico running Arduino-Pico firmware", () => {
  it("Blink toggles LED_BUILTIN (GP25) every 100 ms", () => {
    const runner = runPicoFixture("blink");
    const edges: { high: boolean; ms: number }[] = [];
    runner.onPin((pin, high) => {
      if (pin === "GP25") edges.push({ high, ms: runner.millis });
    });
    runner.runFor(1000);

    expect(edges.length).toBeGreaterThanOrEqual(9);
    expect(edges[0]?.high).toBe(true);
    for (const [prev, next] of edges.slice(1).map((e, i) => [edges[i]!, e] as const)) {
      expect(next.high).toBe(!prev.high);
      expect(next.ms - prev.ms).toBeGreaterThan(99.9);
      expect(next.ms - prev.ms).toBeLessThan(100.5);
    }
    expect(runner.halted).toBe(false);
  });

  it("prints on Serial (USB CDC) and Serial1 (UART0)", () => {
    const runner = runPicoFixture("serial_hello");
    const usb = collectPicoSerial(runner);
    const uart = collectPicoSerial(runner, "uart0");
    runner.runFor(100);
    expect(usb()).toBe("Hello, Pico!\r\n");
    expect(uart()).toBe("Hello, UART!\r\n");
  });

  it("reads USB serial input with Serial.read", () => {
    const runner = runPicoFixture("serial_hello");
    const usb = collectPicoSerial(runner);
    runner.runFor(100);
    runner.writeSerial("hi pico");
    runner.runFor(50);
    expect(usb()).toBe("Hello, Pico!\r\nHI PICO");
  });

  it("times Servo and tone() pulses, which Arduino-Pico makes with PIO", () => {
    const runner = runPicoFixture("servo_tone");
    const rose: Record<string, number> = {};
    const pulses: Record<string, number[]> = { GP3: [], GP4: [] };
    const periods: number[] = [];
    runner.onPin((pin, high) => {
      const us = runner.millis * 1000;
      if (high) {
        if (pin === "GP4" && rose.GP4) periods.push(us - rose.GP4);
        rose[pin] = us;
      } else if (rose[pin]) pulses[pin]?.push(us - rose[pin]);
    });
    runner.runFor(400);
    // tone(4, 1000) for 200 ms, then silence.
    expect(periods.length).toBeGreaterThan(190);
    expect(periods.length).toBeLessThan(205);
    for (const us of periods) expect(us).toBeCloseTo(1000, 0);
    // 90° then 180° of a 1000–2000 µs servo, 50 times a second.
    expect(pulses.GP3!.length).toBeGreaterThan(17);
    expect(pulses.GP3![0]).toBeCloseTo(1500, 0);
    expect(pulses.GP3!.at(-1)).toBeCloseTo(2000, 0);
  });

  it("runs float and double maths through the boot ROM tables", () => {
    const runner = runPicoFixture("float_math");
    const out = collectPicoSerial(runner, "uart0");
    runner.runFor(100);
    expect(out().split("\r\n")).toEqual([
      "0.666667",
      "1.414214",
      "0.909297",
      "7.3891",
      "-4",
      "0.6666666667",
      "1.4142135624",
      "-0.9899924966",
      "1.0986122887",
      "0.5880026035",
      "2147483647", // (long)3e9 saturates, as on hardware
      "done",
      "",
    ]);
  });

  it("reads a button with INPUT_PULLUP and drives an output", () => {
    const runner = runPicoFixture("io");
    runner.runFor(30);
    expect(runner.readPin("GP16")).toBe(false); // pull-up: not pressed
    runner.setPin("GP15", false);
    runner.runFor(30);
    expect(runner.readPin("GP16")).toBe(true);
    runner.releasePin("GP15");
    runner.runFor(30);
    expect(runner.readPin("GP16")).toBe(false);
    expect(runner.isOutput("GP16")).toBe(true);
    expect(runner.isOutput("GP15")).toBe(false);
  });

  it("reads analog voltage on A0 (GP26) with 10-bit analogRead", () => {
    const runner = runPicoFixture("io");
    const out = collectPicoSerial(runner, "uart0");
    runner.setAnalog("GP26", 1.65);
    runner.runFor(60);
    const last = Number(out().trim().split("\r\n").at(-1));
    expect(Math.abs(last - 512)).toBeLessThanOrEqual(1);
    expect(() => runner.setAnalog("GP2", 1)).toThrow(/not an analog pin/);
  });

  it("measures analogWrite(64) PWM on GP17", () => {
    const runner = runPicoFixture("io");
    runner.runFor(10);
    runner.measureDuty("GP17");
    runner.runFor(50);
    expect(Math.abs(runner.getDuty("GP17") - 64 / 255)).toBeLessThan(0.01);
  });

  it("names GP0–GP28 and rejects others", () => {
    expect(PICO_PINS).toHaveLength(29);
    const runner = runPicoFixture("blink");
    expect(() => runner.readPin("GP29" as never)).toThrow(/Unknown Pico pin/);
  });

  it("halts on an image with no program instead of spinning", () => {
    const runner = new PicoRunner(new Uint8Array(0x200)); // zero vector table
    runner.runFor(5);
    expect(runner.millis).toBeLessThanOrEqual(5);
  });

  it("rejects firmware larger than flash", () => {
    expect(() => new PicoRunner(new Uint8Array(3 * 1024 * 1024))).toThrow(/exceeds/);
  });
});
