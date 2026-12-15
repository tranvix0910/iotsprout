import { describe, expect, it } from "vitest";
import { runFixture } from "./fixture";

describe("digital input", () => {
  it("reads INPUT_PULLUP as high when nothing is connected", () => {
    const runner = runFixture("button");
    runner.runFor(10);
    expect(runner.readPin("D13")).toBe(false);
  });

  it("sees a button press and release on D2", () => {
    const runner = runFixture("button");
    runner.runFor(10);
    runner.setPin("D2", false);
    runner.runFor(5);
    expect(runner.readPin("D13")).toBe(true);
    runner.setPin("D2", true);
    runner.runFor(5);
    expect(runner.readPin("D13")).toBe(false);
  });

  it("floats back to high after the button is released", () => {
    const runner = runFixture("button");
    runner.runFor(10);
    runner.setPin("D2", false);
    runner.runFor(5);
    runner.releasePin("D2");
    runner.runFor(5);
    expect(runner.readPin("D13")).toBe(false);
  });

  it("reports changes by Arduino pin name", () => {
    const runner = runFixture("button");
    const seen: string[] = [];
    runner.onArduinoPin((pin, high) => seen.push(`${pin}=${high ? 1 : 0}`));
    runner.runFor(10);
    runner.setPin("D2", false);
    runner.runFor(5);
    expect(seen).toContain("D13=1");
  });
});
