import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "./fixture";

describe("I2C (Wire)", () => {
  it("delivers address and bytes to a device and reads its reply", () => {
    const runner = runFixture("i2c_write");
    const out = collectSerial(runner);
    const written: number[] = [];
    const replies = [0x56, 0x78];
    let stops = 0;
    runner.addI2CDevice(0x27, {
      write: (b) => (written.push(b), true),
      read: () => replies.shift() ?? 0,
      stop: () => stops++,
    });
    runner.runFor(50);
    expect(written).toEqual([0x12, 0x34]);
    expect(out()).toBe("86\r\n120\r\n");
    expect(stops).toBeGreaterThanOrEqual(1);
  });

  it("NACKs an address with no device", () => {
    const runner = runFixture("i2c_write");
    const out = collectSerial(runner);
    runner.runFor(50);
    expect(out()).toBe("");
  });
});

describe("SPI", () => {
  it("sends bytes in order and returns the device's replies", () => {
    const runner = runFixture("spi_transfer");
    const out = collectSerial(runner);
    const sent: number[] = [];
    runner.setSPIDevice((b) => (sent.push(b), b ^ 0xff));
    runner.runFor(50);
    expect(sent).toEqual([0xa1, 0xb2, 0xc3]);
    expect(out()).toBe(`${0xa1 ^ 0xff}\r\n${0xb2 ^ 0xff}\r\n${0xc3 ^ 0xff}\r\n`);
  });
});
