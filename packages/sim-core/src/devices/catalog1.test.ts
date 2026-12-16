import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { Attiny85Runner } from "../avr/attiny85";
import { collectSerial, runFixture } from "../avr/fixture";
import { DS1307_I2C_ADDRESS, Ds1307 } from "./ds1307";
import { IrReceiver, IrRemote, NEC_REPEAT, necFrame } from "./ir";
import { FatImage, MicroSd } from "./microsd";

// These tests run whole sketches for seconds of simulated time: 1 to 3 s locally, but over
// vitest's 5 s default on a busy CI runner.
vi.setConfig({ testTimeout: 30_000 });

const lines = (s: string) => s.trim().split(/\r?\n/);

describe("IR receiver + NEC remote (IRremote)", () => {
  it("builds NEC frames LSB first with the inverted bytes", () => {
    const f = necFrame(0x00, 0xa2);
    expect(f.slice(0, 2)).toEqual([9000, 4500]);
    expect(f).toHaveLength(2 + 64 + 1);
    // Command 0xA2 = 0b10100010, sent LSB first after 16 address bits.
    const bit = (i: number) => (f[2 + 2 * i + 1] === 1687.5 ? 1 : 0);
    const command = Array.from({ length: 8 }, (_, i) => bit(16 + i) << i).reduce((a, b) => a | b);
    const inverse = Array.from({ length: 8 }, (_, i) => bit(24 + i) << i).reduce((a, b) => a | b);
    expect([command, inverse]).toEqual([0xa2, 0x5d]);
    expect(NEC_REPEAT).toEqual([9000, 2250, 562.5]);
  });

  it("a key press decodes as NEC, and holding it sends repeat codes", () => {
    const runner = runFixture("ir_receiver");
    const out = collectSerial(runner);
    new IrReceiver(runner, "D2");
    const remote = new IrRemote(runner);
    // IRremote treats a frame starting under 70 ms after the last edge as a repeat (NEC2).
    runner.runFor(200);
    remote.press(0xa2); // the power key on the common 21-key remote
    runner.runFor(250); // first frame plus two repeats
    remote.release();
    runner.runFor(150);
    remote.press(0x18);
    remote.release();
    runner.runFor(150);
    expect(lines(out())).toEqual(["ready", "NEC 0 A2", "NEC 0 A2 R", "NEC 0 A2 R", "NEC 0 18"]);
  });

  it("an unwired receiver ignores the remote", () => {
    const runner = runFixture("ir_receiver");
    const out = collectSerial(runner);
    new IrReceiver(runner, undefined);
    runner.runFor(50);
    new IrRemote(runner).press(0x30);
    runner.runFor(150);
    expect(lines(out())).toEqual(["ready"]);
  });
});

describe("DS1307 real-time clock (RTClib)", () => {
  it("is read, set and ticks with simulated time; RAM and SQW work", () => {
    const runner = runFixture("ds1307");
    const out = collectSerial(runner);
    const rtc = new Ds1307(runner, "D2", new Date(2025, 5, 15, 8, 30, 0)); // Sunday
    runner.addI2CDevice(DS1307_I2C_ADDRESS, rtc);
    // SQW is an input to the board, so sample PIND bit 2 to see the 1 Hz square wave.
    const pind = runner.ports.D.portConfig.PIN;
    const samples: boolean[] = [];
    for (let t = 0; t < 3100; t += 50) {
      runner.runFor(50);
      samples.push(((runner.cpu.data[pind] ?? 0) & 0x04) !== 0);
    }
    // RTClib's dayOfTheWeek(): 0 = Sunday. Thursday 31 Dec 2026 rolls over to Friday 1 Jan 2027.
    expect(lines(out())).toEqual([
      "running",
      "2025-06-15 08:30:00 0",
      "42",
      "2026-12-31 23:59:59 4",
      "2027-01-01 00:00:00 5",
      "2027-01-01 00:00:01 5",
    ]);
    expect(rtc.now()).toEqual(new Date(2027, 0, 1, 0, 0, 1));
    expect(rtc.registers[0x08 + 5]).toBe(42);
    // At 1 Hz SQW toggles every 500 ms: 5 or 6 edges in the 3.1 s run.
    const edges = samples.slice(1).filter((v, i) => v !== samples[i]).length;
    expect(edges).toBeGreaterThanOrEqual(5);
    expect(edges).toBeLessThanOrEqual(6);
    const high = samples.filter(Boolean).length / samples.length;
    expect(Math.abs(high - 0.5)).toBeLessThan(0.1);
  });

  it("reports halted while CH is set, and keeps 12-hour mode", () => {
    const runner = runFixture("blink");
    const rtc = new Ds1307(runner, undefined, new Date(2026, 0, 1, 13, 0, 0));
    const write = (bytes: number[]) => {
      rtc.connect(true);
      for (const b of bytes) rtc.write(b);
      rtc.stop();
    };
    write([0x00, 0x80 | 0x05]); // CH set, 5 s
    runner.runFor(1500);
    expect(rtc.running).toBe(false);
    expect(rtc.now().getSeconds()).toBe(5);
    write([0x02, 0x40 | 0x20 | 0x01]); // 12-hour mode, 1 PM
    write([0x00, 0x05]); // start the clock
    runner.runFor(1100);
    expect(rtc.running).toBe(true);
    expect(rtc.now().getHours()).toBe(13);
    expect(rtc.registers[2]).toBe(0x61);
    expect(rtc.registers[0]).toBe(0x06);
  });
});

describe("microSD card (SdFat)", () => {
  it("mounts, reads a file the canvas put there and keeps what the sketch wrote", () => {
    const runner = runFixture("microsd");
    const out = collectSerial(runner);
    const sd = new MicroSd(runner, "D10");
    sd.image.writeFile("hello.txt", "Hello from the SD card!\n");
    runner.setSPIDevice(sd.transfer);
    runner.runFor(500);
    const text = lines(out());
    expect(text.slice(0, 2)).toEqual(["16", "Hello from the SD card!"]);
    expect(text.at(-1)).toBe("done");
    expect(text.some((l) => /^\s*24 HELLO\.TXT$/.test(l))).toBe(true);
    expect(sd.image.readText("log.txt")).toBe("written by the sketch\r\n");
    expect(sd.image.list().sort()).toEqual(["HELLO.TXT", "LOG.TXT"]);
    expect(sd.commands.slice(0, 4)).toEqual([0, 8, 55, 41]);
  });

  it("fails init without a card on the bus", () => {
    const runner = runFixture("microsd");
    const out = collectSerial(runner);
    new MicroSd(runner, "D10"); // never attached to SPI: MISO reads 0xFF
    runner.runFor(2500);
    expect(lines(out())).toEqual(["init failed"]);
  });

  it("FatImage keeps multi-cluster files and frees their clusters on delete", () => {
    const image = new FatImage();
    const big = new Uint8Array(5000).map((_, i) => i & 0xff);
    image.writeFile("data.bin", big);
    expect(image.readFile("DATA.BIN")).toEqual(big);
    image.writeFile("data.bin", "short");
    expect(image.readText("data.bin")).toBe("short");
    image.deleteFile("data.bin");
    expect(image.list()).toEqual([]);
    expect(() => image.writeFile("too-long-name.txt", "")).toThrow(/8\.3/);
  });
});

describe("Franzininho (ATtiny85, ATTinyCore)", () => {
  const hex = readFileSync(
    new URL("../../test/fixtures/attiny85/tiny_io.hex", import.meta.url),
    "utf8",
  );

  it("runs millis(), digital I/O with a pull-up and analogRead", () => {
    const tiny = new Attiny85Runner(hex);
    tiny.setAnalog("PB2", 1);
    // Count PB1 edges: it toggles every 250 ms if millis() runs at the right rate.
    let edges = 0;
    tiny.onPin((pin) => pin === "PB1" && edges++);
    tiny.runFor(1010);
    expect(edges).toBe(4);
    expect(tiny.readPin("PB4")).toBe(true); // PB3 floats HIGH on its pull-up
    expect(tiny.readPin("PB0")).toBe(false); // 1 V reads about 205
    tiny.setPin("PB3", false);
    tiny.setAnalog("PB2", 4);
    tiny.runFor(5);
    expect(tiny.readPin("PB4")).toBe(false);
    expect(tiny.readPin("PB0")).toBe(true);
    tiny.releasePin("PB3");
    tiny.runFor(5);
    expect(tiny.readPin("PB4")).toBe(true);
    expect(tiny.isOutput("PB1")).toBe(true);
    expect(tiny.isOutput("PB3")).toBe(false);
  });

  it("USI two-wire mode drives SDA, and the ADC honours the 2.56 V reference", () => {
    const usi = new Attiny85Runner(
      readFileSync(
        new URL("../../test/fixtures/attiny85/tiny_usi_adc.hex", import.meta.url),
        "utf8",
      ),
    );
    usi.setAnalog("PB2", 1);
    usi.runFor(50);
    expect(usi.readPin("PB0")).toBe(true);
    expect(usi.readPin("PB4")).toBe(true); // 1 V of 2.56 V reads about 400, not 205
    usi.runFor(100);
    expect(usi.readPin("PB0")).toBe(false);
  });
});

describe("Franzininho Blink and Serial", () => {
  const load = (name: string) =>
    new Attiny85Runner(
      readFileSync(new URL(`../../test/fixtures/attiny85/${name}.hex`, import.meta.url), "utf8"),
    );

  it("Blink toggles the LED on PB1 every 100 ms", () => {
    const tiny = load("blink");
    const at: number[] = [];
    tiny.onPin((pin) => pin === "PB1" && at.push(tiny.millis));
    tiny.runFor(1000);
    expect(at.length).toBeGreaterThanOrEqual(9);
    for (const [a, b] of at.slice(1).map((t, i) => [at[i]!, t] as const))
      expect(Math.abs(b - a - 100)).toBeLessThan(1.5);
  });

  it("decodes the software UART on PB0 at 9600 baud", () => {
    const tiny = load("serial_hello");
    let out = "";
    tiny.onSerial((t) => (out += t), 9600);
    tiny.runFor(650);
    expect(out).toBe("Hello, ATtiny!\r\n1\r\n2\r\n3\r\n");
  });

  it("decodes 115200 baud, including 0x00 and 0xFF bytes", () => {
    const tiny = load("serial_fast");
    let out = "";
    tiny.onSerial((t) => (out += t), 115200);
    tiny.runFor(20);
    expect(out).toBe("Fast: 0x55 U, 0x00 and 0xFF bytes follow\r\n\u0000ÿ\r\n");
  });
});

describe("Franzininho Serial input", () => {
  it("reads bits sent to PB1 and echoes them", () => {
    const tiny = new Attiny85Runner(
      readFileSync(
        new URL("../../test/fixtures/attiny85/serial_echo.hex", import.meta.url),
        "utf8",
      ),
    );
    let out = "";
    tiny.onSerial((t) => (out += t), 9600);
    tiny.runFor(10);
    tiny.writeSerial("hi!");
    tiny.runFor(20);
    expect(out).toBe("HI!");
  });
});
