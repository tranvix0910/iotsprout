/** Measures the duty cycle of a pin from its edge times (in CPU cycles). */
export class DutyMeter {
  private lastEdge: number | undefined;
  private high = false;
  private highCycles = 0;
  private windowStart: number;

  constructor(now: number) {
    this.windowStart = now;
  }

  edge(high: boolean, now: number): void {
    if (this.high && this.lastEdge !== undefined) this.highCycles += now - this.lastEdge;
    this.high = high;
    this.lastEdge = now;
  }

  /** Fraction of time high (0–1) since the last reset. */
  duty(now: number): number {
    const span = now - this.windowStart;
    if (span <= 0) return this.high ? 1 : 0;
    const open =
      this.high && this.lastEdge !== undefined
        ? now - Math.max(this.lastEdge, this.windowStart)
        : 0;
    return (this.highCycles + open) / span;
  }

  reset(now: number): void {
    this.windowStart = now;
    this.highCycles = 0;
    if (this.lastEdge !== undefined) this.lastEdge = now;
  }
}
