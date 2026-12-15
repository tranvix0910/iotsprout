import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "./fixture";

describe("Serial (USART0)", () => {
  it("prints from Serial.println", () => {
    const runner = runFixture("serial_hello");
    const out = collectSerial(runner);
    runner.runFor(50);
    expect(out()).toBe("Hello, IoTSprout!\r\n");
  });

  it("reads input with Serial.read", () => {
    const runner = runFixture("serial_echo");
    const out = collectSerial(runner);
    runner.runFor(5);
    runner.writeSerial("hi iot");
    runner.runFor(20);
    expect(out()).toBe("HI IOT");
  });
});
