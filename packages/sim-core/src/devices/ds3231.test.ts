import { describe, expect, it, vi } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { DS3231_I2C_ADDRESS, Ds3231 } from "./ds3231";

vi.setConfig({ testTimeout: 30_000 });

const lines = (s: string) => s.trim().split(/\r?\n/);
const write = (rtc: Ds3231, bytes: number[]) => {
  rtc.connect(true);
  for (const b of bytes) rtc.write(b);
  rtc.stop();
};
const read = (rtc: Ds3231, reg: number, n: number) => {
  write(rtc, [reg]);
  rtc.connect(false);
  const out = Array.from({ length: n }, () => rtc.read());
  rtc.stop();
  return out;
};

describe("DS3231 with RTClib", () => {
  it("keeps time across New Year, fires alarm 1 on INT, then outputs 1 Hz on SQW", () => {
    const runner = runFixture("ds3231");
    const out = collectSerial(runner);
    const rtc = new Ds3231(runner, "D2", new Date(2025, 0, 1), 21.3);
    runner.addI2CDevice(DS3231_I2C_ADDRESS, rtc);
    for (let ms = 0; ms < 5000 && !out().includes("00:00:02"); ms += 100) runner.runFor(100);
    // RTClib's dayOfTheWeek(): 0 = Sunday. 31 Dec 2026 is a Thursday.
    expect(lines(out()).slice(0, 9)).toEqual([
      "lost power", // OSF is set at first power-up
      "ok", // adjust() clears OSF
      "21.25", // 0.25 °C resolution
      "2026-12-31 23:59:58 4 0 1",
      "2026-12-31 23:59:59 4 0 1",
      "2027-01-01 00:00:00 5 0 1",
      "2027-01-01 00:00:01 5 1 0", // A1F set and INT pulled LOW (A1IE, INTCN)
      "1", // clearing A1F releases INT
      "2027-01-01 00:00:02 5 0 1",
    ]);
    // With INTCN cleared and RS = 00, SQW is 1 Hz: one edge every 500 ms.
    const pind = runner.ports.D.portConfig.PIN;
    const samples: boolean[] = [];
    for (let t = 0; t < 3000; t += 50) {
      runner.runFor(50);
      samples.push(((runner.cpu.data[pind] ?? 0) & 0x04) !== 0);
    }
    const edges = samples.slice(1).filter((v, i) => v !== samples[i]).length;
    expect(edges).toBeGreaterThanOrEqual(5);
    expect(edges).toBeLessThanOrEqual(6);
    // 3 s after the 00:00:02 line.
    expect(rtc.now()).toEqual(new Date(2027, 0, 1, 0, 0, 5));
  });
});

describe("DS3231 registers (Maxim DS3231 datasheet)", () => {
  it("powers up with control 0x1C and status OSF|EN32kHz", () => {
    const rtc = new Ds3231(runFixture("blink"), undefined, new Date(2026, 0, 1));
    expect(read(rtc, 0x0e, 2)).toEqual([0x1c, 0x88]);
    // Writing 1 to OSF does nothing; writing 0 clears it. EN32kHz is plain read/write.
    write(rtc, [0x0f, 0x80]);
    expect(read(rtc, 0x0f, 1)).toEqual([0x80]);
    write(rtc, [0x0f, 0x00]);
    expect(read(rtc, 0x0f, 1)).toEqual([0x00]);
  });

  it("encodes temperature in 0.25 °C steps, two's complement, and converts on CONV", () => {
    const runner = runFixture("blink");
    const rtc = new Ds3231(runner, undefined, new Date(2026, 0, 1));
    rtc.temperature = 25.5;
    // Power-on conversion has already run with the default 25 °C.
    expect(read(rtc, 0x11, 2)).toEqual([25, 0x00]);
    rtc.temperature = -0.25;
    write(rtc, [0x0e, 0x1c | 0x20]); // CONV
    expect(read(rtc, 0x0f, 1)[0]! & 0x04).toBe(0x04); // BSY during the conversion
    runner.runFor(250);
    expect(read(rtc, 0x0e, 1)[0]! & 0x20).toBe(0); // CONV clears when done
    expect(read(rtc, 0x11, 2)).toEqual([0xff, 0xc0]); // −0.25 °C = 11111111.11
  });

  it("matches alarm 1 by the A1M mask bits and alarm 2 at 00 seconds", () => {
    const runner = runFixture("blink");
    const rtc = new Ds3231(runner, undefined, new Date(2026, 2, 10, 7, 59, 58));
    // Alarm 1: hours, minutes and seconds match (A1M4 only) at 08:00:00.
    write(rtc, [0x07, 0x00, 0x00, 0x08, 0x80]);
    // Alarm 2: once per minute (A2M2–A2M4 set).
    write(rtc, [0x0b, 0x80, 0x80, 0x80]);
    write(rtc, [0x0f, 0x00]);
    runner.runFor(1100);
    expect(read(rtc, 0x0f, 1)[0]! & 0x03).toBe(0);
    runner.runFor(1000);
    expect(read(rtc, 0x0f, 1)[0]! & 0x03).toBe(0x03);
  });

  it("rolls 2099 into 2100 with the century bit and counts 12-hour time", () => {
    const runner = runFixture("blink");
    const rtc = new Ds3231(runner, undefined, new Date(2099, 11, 31, 23, 59, 59));
    runner.runFor(1100);
    const [, , , , date, month, year] = read(rtc, 0x00, 7);
    expect([date, month, year]).toEqual([0x01, 0x81, 0x00]);
    expect(rtc.now()).toEqual(new Date(2100, 0, 1, 0, 0, 0));
    write(rtc, [0x02, 0x40 | 0x20 | 0x11]); // 12-hour mode, 11 PM
    expect(rtc.now().getHours()).toBe(23);
  });
});
