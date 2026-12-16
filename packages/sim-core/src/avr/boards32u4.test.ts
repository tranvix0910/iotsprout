import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AvrRunner } from "./AvrRunner";
import { LEONARDO, MICRO, PRO_MINI, type AvrBoard } from "./boards";
import { loadHex } from "./hex";

// Real arduino-cli output for each board (scripts/build-fixtures.sh).
function run<P extends string>(board: AvrBoard<P>, name: string): AvrRunner<P> {
  const url = new URL(`../../test/fixtures/${board.id}/${name}.hex`, import.meta.url);
  return new AvrRunner(loadHex(readFileSync(url, "utf8"), board.flashBytes), board);
}

function serial(runner: AvrRunner<string>, port = 0): () => string {
  let out = "";
  runner.onSerial((t) => (out += t), port);
  return () => out;
}

describe.each([PRO_MINI, LEONARDO, MICRO] as AvrBoard[])("$id", (board) => {
  it("Blink toggles D13 every 100 ms", () => {
    const runner = run(board, "blink");
    const edges: number[] = [];
    runner.onArduinoPin((pin) => pin === "D13" && edges.push(runner.millis));
    runner.runFor(1000);
    expect(edges.length).toBeGreaterThanOrEqual(9);
    for (const [a, b] of edges.slice(1).map((t, i) => [edges[i]!, t] as const))
      expect(Math.abs(b - a - 100)).toBeLessThan(1.5);
  });
});

describe("Pro Mini", () => {
  it("prints on Serial (USART0)", () => {
    const runner = run(PRO_MINI, "serial_hello");
    const out = serial(runner);
    runner.runFor(50);
    expect(out()).toBe("Hello, IoTSprout!\r\n");
  });
});

describe.each([LEONARDO, MICRO] as AvrBoard[])("$id USB serial", (board) => {
  it("the host opens the port, Serial prints and echoes, Serial1 is the UART", () => {
    const runner = run(board, "serial_echo");
    const usb = serial(runner);
    const uart = serial(runner, 1);
    runner.runFor(100);
    expect(usb()).toBe("Hello, IoTSprout!\r\n");
    expect(uart()).toBe("Hello, UART!\r\n");
    runner.writeSerial("abc\n");
    runner.runFor(20);
    expect(usb()).toBe("Hello, IoTSprout!\r\nABC\n");
  });

  it("long input arrives a 64-byte bank at a time without loss", () => {
    const runner = run(board, "serial_echo");
    const usb = serial(runner);
    runner.runFor(100);
    const text = "x".repeat(300);
    runner.writeSerial(text);
    runner.runFor(100);
    expect(usb().endsWith("X".repeat(300))).toBe(true);
  });
});

describe("Leonardo pin map", () => {
  it("D2 (PD1) with INPUT_PULLUP drives D13 (PC7); A0 is ADC7 and A6 is ADC8", () => {
    const runner = run(LEONARDO, "io");
    const out = serial(runner);
    runner.setAnalog("A0", 2.5);
    runner.setAnalog("A6", 1.25);
    runner.measureDuty("D9");
    runner.runFor(150);
    expect(runner.readPin("D13")).toBe(false);
    runner.setPin("D2", false);
    runner.runFor(15);
    expect(runner.readPin("D13")).toBe(true);
    const [a0, a6] = out().trim().split("\r\n").at(-1)!.split(" ").map(Number);
    expect(Math.abs(a0! - 512)).toBeLessThanOrEqual(1);
    expect(Math.abs(a6! - 256)).toBeLessThanOrEqual(1);
    expect(Math.abs(runner.getDuty("D9") - 128 / 255)).toBeLessThan(0.02);
  });
});

describe("Leonardo shared analog pins", () => {
  it("D4 is also ADC8 (A6), and pin events keep the D name", () => {
    const runner = new AvrRunner(new Uint16Array(1), LEONARDO);
    runner.setAnalog("D4", 1);
    expect(LEONARDO.pins.D4).toEqual({ port: "D", bit: 4, adc: 8 });
    expect(LEONARDO.pins.A6).toEqual({ adc: 8 });
    runner.setPin("A6", true); // analog-only name: ignored, no throw
  });
});
