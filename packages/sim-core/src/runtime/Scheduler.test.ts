import { describe, expect, it } from "vitest";
import { Scheduler } from "./Scheduler";

function fakeClock() {
  let t = 0;
  const queue: (() => void)[] = [];
  return {
    now: () => t,
    schedule: (fn: () => void) => queue.push(fn),
    /** Advance wall time by `ms` and run the scheduled frame. */
    frame(ms: number) {
      t += ms;
      queue.shift()?.();
    },
    advance: (ms: number) => (t += ms),
  };
}

describe("Scheduler", () => {
  it("keeps simulated time in step with wall time", () => {
    const clock = fakeClock();
    let simulated = 0;
    const s = new Scheduler({ runFor: (ms) => (simulated += ms) }, clock);
    s.resume();
    for (let i = 0; i < 60; i++) clock.frame(16);
    expect(Math.abs(simulated - 60 * 16) / (60 * 16)).toBeLessThan(0.05);
    expect(s.speed).toBeCloseTo(1);
  });

  it("does not try to catch up after the tab was hidden", () => {
    const clock = fakeClock();
    let simulated = 0;
    const s = new Scheduler({ runFor: (ms) => (simulated += ms) }, { ...clock, maxStepMs: 50 });
    s.resume();
    clock.frame(10_000);
    expect(simulated).toBe(50);
  });

  it("stops within its time budget when the CPU is too slow, and reports the speed", () => {
    const clock = fakeClock();
    // each 1 ms of simulation costs 4 ms of wall time
    const s = new Scheduler({ runFor: () => clock.advance(4) }, { ...clock, budgetMs: 12 });
    s.resume();
    clock.frame(16);
    expect(s.simulatedMs).toBe(3);
    expect(s.speed).toBeCloseTo(3 / 16);
  });

  it("pauses, resumes and resets", () => {
    const clock = fakeClock();
    let simulated = 0;
    const s = new Scheduler({ runFor: (ms) => (simulated += ms) }, clock);
    s.resume();
    clock.frame(16);
    s.pause();
    clock.frame(16);
    expect(simulated).toBe(16);
    s.reset({ runFor: () => {} });
    expect(s.simulatedMs).toBe(0);
    s.resume();
    expect(s.isRunning).toBe(true);
  });
});
