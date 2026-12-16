import { describe, expect, it, vi } from "vitest";
import { runFixture } from "../avr/fixture";
import { RelayKs2e } from "./relayKs2e";

vi.setConfig({ testTimeout: 30_000 });

describe("KS2E-M-DC5 DPDT relay", () => {
  it("pulls in at 3.75 V or more, drops out at 0.5 V or less, and holds in between", () => {
    const relay = new RelayKs2e(runFixture("blink"), {}, { operateMs: 0, releaseMs: 0 });
    relay.coilVolts = 3.7;
    expect(relay.energized).toBe(false);
    relay.coilVolts = 3.75;
    expect(relay.energized).toBe(true);
    relay.coilVolts = 1; // above the release voltage: stays on (hysteresis)
    expect(relay.energized).toBe(true);
    relay.coilVolts = 0.5;
    expect(relay.energized).toBe(false);
    relay.coilVolts = -5; // the coil is not polarized
    expect(relay.energized).toBe(true);
  });

  it("switches both poles from NC to NO after the operate time and back after release", () => {
    // blink drives D13 HIGH for 100 ms, then LOW for 100 ms.
    const runner = runFixture("blink");
    const relay = new RelayKs2e(runner, { coil1: "D13", coil2: "low" });
    let rose = -1;
    let fell = -1;
    runner.onArduinoPin((pin, high) => {
      if (pin !== "D13") return;
      if (high && rose < 0) rose = runner.millis;
      if (!high && rose >= 0 && fell < 0) fell = runner.millis;
    });
    while (rose < 0) runner.runFor(0.5);
    expect(relay.contacts()).toEqual({ P1: "NC1", P2: "NC2" });
    runner.runFor(relay.operateMs - 0.5);
    expect(relay.energized).toBe(false);
    runner.runFor(1);
    expect(relay.contacts()).toEqual({ P1: "NO1", P2: "NO2" });
    while (fell < 0) runner.runFor(0.5);
    runner.runFor(relay.releaseMs - (runner.millis - fell) - 0.5);
    expect(relay.energized).toBe(true);
    runner.runFor(1);
    expect(relay.contacts()).toEqual({ P1: "NC1", P2: "NC2" });
  });
});
