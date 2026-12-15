/** Something that can advance simulated time, like AvrRunner. */
export interface Steppable {
  runFor(ms: number): void;
}

export interface SchedulerOptions {
  /** Wall-clock source in ms. Defaults to performance.now. */
  now?: () => number;
  /** Calls `fn` again soon. Defaults to requestAnimationFrame, or setTimeout(16) outside a browser. */
  schedule?: (fn: () => void) => void;
  /** Most simulated time run per tick, so a stalled tab never tries to catch up all at once. */
  maxStepMs?: number;
  /** Most wall time spent simulating per tick, to keep the UI responsive. */
  budgetMs?: number;
}

/**
 * Runs a simulation in step with wall-clock time. If the CPU cannot keep up, simulated time
 * falls behind rather than freezing the page; `speed` reports the ratio.
 */
export class Scheduler {
  private running = false;
  private lastWall = 0;
  private readonly now: () => number;
  private readonly schedule: (fn: () => void) => void;
  private readonly maxStepMs: number;
  private readonly budgetMs: number;
  /** Simulated ms divided by wall ms over the last tick (1 = real time). */
  speed = 1;
  simulatedMs = 0;

  constructor(
    private target: Steppable,
    options: SchedulerOptions = {},
  ) {
    this.now = options.now ?? (() => performance.now());
    this.schedule =
      options.schedule ??
      (typeof requestAnimationFrame === "function"
        ? (fn) => requestAnimationFrame(() => fn())
        : (fn) => setTimeout(fn, 16));
    this.maxStepMs = options.maxStepMs ?? 50;
    this.budgetMs = options.budgetMs ?? 12;
  }

  get isRunning(): boolean {
    return this.running;
  }

  resume(): void {
    if (this.running) return;
    this.running = true;
    this.lastWall = this.now();
    this.schedule(() => this.tick());
  }

  pause(): void {
    this.running = false;
  }

  /** Swap in a fresh target (e.g. a new AvrRunner after Reset) and zero the clock. */
  reset(target: Steppable): void {
    this.target = target;
    this.simulatedMs = 0;
    this.lastWall = this.now();
  }

  /** One scheduling step. Public so tests can drive it with a fake clock. */
  tick(): void {
    if (!this.running) return;
    const start = this.now();
    const owed = Math.min(start - this.lastWall, this.maxStepMs);
    this.lastWall = start;

    // Run in 1 ms slices until the debt is paid or the time budget is spent.
    let done = 0;
    while (done < owed && this.now() - start < this.budgetMs) {
      const slice = Math.min(1, owed - done);
      this.target.runFor(slice);
      done += slice;
    }
    this.simulatedMs += done;
    this.speed = owed > 0 ? done / owed : 1;
    this.schedule(() => this.tick());
  }
}
