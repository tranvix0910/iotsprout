import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AvrRunner } from "./AvrRunner";
import { MEGA, NANO, UNO, type AvrBoard } from "./boards";
import { loadHex } from "./hex";

// Fixtures in test/fixtures/{nano,mega} are real arduino-cli output for arduino:avr:nano and
// arduino:avr:mega, built by scripts/build-fixtures.sh.
function run<P extends string>(board: AvrBoard<P>, name: string): AvrRunner<P> {
  const url = new URL(`../../test/fixtures/${board.id}/${name}.hex`, import.meta.url);
  return new AvrRunner(loadHex(readFileSync(url, "utf8"), board.flashBytes), board);
}

function serial(runner: AvrRunner<string>, port = 0): () => string {
  let out = "";
  runner.onSerial((t) => (out += t), port);
  return () => out;
}

describe.each([NANO, MEGA] as AvrBoard[])("$id starter sketches", (board) => {
  it("Blink toggles D13 every 100 ms", () => {
    const runner = run(board, "blink");
    const edges: number[] = [];
    runner.onArduinoPin((pin) => pin === "D13" && edges.push(runner.millis));
    runner.runFor(1000);
    expect(edges.length).toBeGreaterThanOrEqual(9);
    for (const [a, b] of edges.slice(1).map((t, i) => [edges[i]!, t] as const))
      expect(Math.abs(b - a - 100)).toBeLessThan(1.5);
  });

  it("prints on Serial", () => {
    const runner = run(board, "serial_hello");
    const out = serial(runner);
    runner.runFor(50);
    expect(out()).toBe("Hello, IoTSprout!\r\n");
  });

  it("Button: D2 with INPUT_PULLUP lights D13 when pressed", () => {
    const runner = run(board, "button");
    runner.runFor(5);
    expect(runner.readPin("D13")).toBe(false);
    runner.setPin("D2", false);
    runner.runFor(5);
    expect(runner.readPin("D13")).toBe(true);
    runner.releasePin("D2");
    runner.runFor(5);
    expect(runner.readPin("D13")).toBe(false);
  });

  it("Potentiometer: analogRead(A0) follows the voltage", () => {
    const runner = run(board, "analog_read");
    const out = serial(runner);
    runner.setAnalog("A0", 2.5);
    runner.runFor(50);
    const last = Number(out().trim().split("\r\n").at(-1));
    expect(Math.abs(last - 512)).toBeLessThanOrEqual(1);
  });

  it("Servo: 50 Hz pulses of about 1.5 ms on D9", () => {
    const runner = run(board, "servo");
    const rising: number[] = [];
    const widths: number[] = [];
    let riseAt = 0;
    runner.onArduinoPin((pin, high) => {
      if (pin !== "D9") return;
      if (high) rising.push((riseAt = runner.millis));
      else if (rising.length) widths.push(runner.millis - riseAt);
    });
    runner.runFor(300);
    const periods = rising.slice(1).map((t, i) => t - rising[i]!);
    expect(periods.length).toBeGreaterThanOrEqual(8);
    for (const p of periods) expect(Math.abs(p - 20)).toBeLessThan(0.2);
    for (const w of widths) expect(Math.abs(w - 1.5)).toBeLessThan(0.1);
  });

  it("Fade: analogWrite duty on D9, D3 and D6 matches the level", () => {
    const runner = run(board, "pwm_levels");
    const pins = ["D9", "D3", "D6"];
    for (const pin of pins) runner.measureDuty(pin);
    for (const level of [0, 64, 128, 255]) {
      runner.runFor(10);
      for (const pin of pins) runner.resetDuty(pin);
      runner.runFor(80);
      for (const pin of pins)
        expect(Math.abs(runner.getDuty(pin) - level / 255), pin).toBeLessThan(0.01);
      runner.runFor(10);
    }
  });
});

describe("Arduino Nano", () => {
  it("reads the analog-only pins A6 and A7", () => {
    const runner = run(NANO, "analog_a7");
    const out = serial(runner);
    runner.setAnalog("A6", 1.25);
    runner.setAnalog("A7", 5);
    runner.runFor(50);
    const [a6, a7] = out().trim().split("\r\n").at(-1)!.split(" ").map(Number);
    expect(Math.abs(a6! - 256)).toBeLessThanOrEqual(1);
    expect(a7).toBe(1023);
    expect(() => runner.readPin("A7")).toThrow(/analog-only/);
    // A button wired to A6 makes resolve() report a digital level; it must not crash the run.
    expect(() => runner.setPin("A6", true)).not.toThrow();
    expect(() => runner.releasePin("A6")).not.toThrow();
    expect(() => runner.setPin("D20" as never, true)).toThrow(/Unknown/);
  });

  it("plays tone() on D8 at 440 Hz", () => {
    const runner = run(NANO, "tone");
    const rising: number[] = [];
    runner.onArduinoPin((pin, high) => pin === "D8" && high && rising.push(runner.millis));
    runner.runFor(100);
    const hz = ((rising.length - 1) / (rising.at(-1)! - rising[0]!)) * 1000;
    expect(Math.abs(hz - 440) / 440).toBeLessThan(0.01);
  });
});

describe("Arduino Mega 2560", () => {
  it("drives the high pins and reads A15 through MUX5", () => {
    const runner = run(MEGA, "mega_io");
    const out = serial(runner);
    runner.setAnalog("A15", 1.25);
    runner.runFor(50);
    expect(Math.abs(Number(out().trim().split("\r\n").at(-1)) - 256)).toBeLessThanOrEqual(1);
    expect(runner.isOutput("D53")).toBe(true);
    expect(runner.readPin("D53")).toBe(false);
    runner.setPin("D22", false);
    runner.runFor(30);
    expect(runner.readPin("D53")).toBe(true);
  });

  it("prints on Serial1, Serial2 and Serial3", () => {
    const runner = run(MEGA, "mega_io");
    const outs = [1, 2, 3].map((port) => serial(runner, port));
    runner.runFor(50);
    expect(outs.map((o) => o())).toEqual(["one\r\n", "two\r\n", "three\r\n"]);
  });

  it("reads input on Serial2", () => {
    const runner = run(MEGA, "mega_echo");
    const out = serial(runner, 2);
    runner.runFor(5);
    runner.writeSerial("mega", 2);
    runner.runFor(20);
    expect(out()).toBe("MEGA");
  });

  it.each([
    ["D2", 64, "Timer3 OC3B"],
    ["D7", 128, "Timer4 OC4B"],
    ["D44", 192, "Timer5 OC5C"],
  ] as const)("PWM on %s (%s duty, %s)", (pin, level, _timer) => {
    const runner = run(MEGA, "mega_io");
    runner.runFor(10);
    runner.measureDuty(pin);
    runner.runFor(40);
    expect(Math.abs(runner.getDuty(pin) - level / 255)).toBeLessThan(0.01);
  });

  it("plays tone() on D8 at 440 Hz", () => {
    const runner = run(MEGA, "tone");
    const rising: number[] = [];
    runner.onArduinoPin((pin, high) => pin === "D8" && high && rising.push(runner.millis));
    runner.runFor(100);
    const hz = ((rising.length - 1) / (rising.at(-1)! - rising[0]!)) * 1000;
    expect(Math.abs(hz - 440) / 440).toBeLessThan(0.01);
  });

  it("has no Serial4", () => {
    const runner = run(MEGA, "blink");
    expect(() => runner.onSerial(() => {}, 4)).toThrow(/no Serial4/);
  });
});

describe("board pin maps", () => {
  it.each([UNO, NANO, MEGA] as AvrBoard[])(
    "$id maps every digital pin to a distinct port bit",
    (board) => {
      const bits = Object.values(board.pins)
        .filter((p) => p.port)
        .map((p) => `${p.port}${p.bit}`);
      expect(new Set(bits).size).toBe(bits.length);
      for (const p of Object.values(board.pins))
        if (p.port) expect(board.ports[p.port]).toBeDefined();
    },
  );

  it("matches the Mega variant at a few landmarks", () => {
    expect(MEGA.pins.D13).toEqual({ port: "B", bit: 7 });
    expect(MEGA.pins.D4).toEqual({ port: "G", bit: 5 });
    expect(MEGA.pins.D21).toEqual({ port: "D", bit: 0 });
    expect(MEGA.pins.D53).toEqual({ port: "B", bit: 0 });
    expect(MEGA.pins.A8).toEqual({ port: "K", bit: 0, adc: 8 });
    expect(Object.keys(MEGA.pins)).toHaveLength(70);
  });

  it("rejects programs larger than the board's flash", () => {
    expect(() => new AvrRunner(new Uint16Array(0x4001))).toThrow(/larger than the uno flash/);
  });

  it("loads HEX records above 64 KiB with extended addresses", () => {
    // :02000004 0001 → base 0x10000; then 2 bytes at 0x0000
    const hex = [":020000040001F9", ":02000000ABCD86", ":00000001FF"].join("\n");
    const flash = new Uint8Array(loadHex(hex, MEGA.flashBytes).buffer);
    expect([flash[0x10000], flash[0x10001]]).toEqual([0xab, 0xcd]);
    expect(() => loadHex(hex)).toThrow(/exceeds flash/);
  });
});
