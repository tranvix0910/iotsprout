/**
 * Seeded pseudo-random numbers (mulberry32). Every source of noise in the world draws from one
 * of these, so a run with the same seed and inputs always gives the same trajectory.
 */
export class Rng {
  private s: number;

  constructor(seed = 1) {
    this.s = seed >>> 0;
  }

  /** Uniform in [0, 1). */
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Integer in [0, n). */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  /** Normal with mean 0 and standard deviation `sd` (Box-Muller). */
  normal(sd = 1): number {
    const u = 1 - this.next(); // (0, 1], so the log is finite
    return sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.next());
  }
}
