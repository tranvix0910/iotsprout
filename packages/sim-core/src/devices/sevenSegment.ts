import type { AvrRunner } from "../avr/AvrRunner";
import { type ArduinoPin, pinOf } from "../avr/pins";

/** A board pin, or a pin tied to a supply ("high") or ground ("low"). */
export type PinSource = ArduinoPin | "high" | "low";

const SEGMENTS = ["A", "B", "C", "D", "E", "F", "G", "DP"] as const;

export interface SevenSegmentPins {
  /** Segment lines A–G and DP, shared by all digits. */
  segments: Partial<Record<(typeof SEGMENTS)[number], PinSource>>;
  /** Common pin of each digit, leftmost first. */
  digits: (PinSource | undefined)[];
  /** Colon LED: CLN and COM pins (anode/cathode swap with `common`). */
  colon?: { cln?: PinSource; com?: PinSource };
}

/** Output level a pin is driven to, or undefined while it is an input (floating or pull-up). */
export function drivenLevel(runner: AvrRunner, pin: PinSource | undefined): boolean | undefined {
  if (pin === undefined) return undefined;
  if (pin === "high" || pin === "low") return pin === "high";
  const { port, bit } = pinOf(pin);
  const ddr = runner.cpu.data[runner.ports[port].portConfig.DDR] ?? 0;
  return (ddr & (1 << bit)) !== 0 ? runner.readPin(pin) : undefined;
}

/**
 * A multiplexed multi-digit 7-segment display. A segment of a digit glows while its anode is
 * driven HIGH and its cathode LOW (common cathode: segment HIGH, digit LOW; common anode: digit
 * HIGH, segment LOW). Sketches light one digit or one segment at a time, so the model integrates
 * on-time between samples, like the eye does, and reports each LED's duty cycle.
 */
export class SevenSegmentMux {
  private readonly lit: Float64Array;
  private since: number;
  private last: number;
  private current: boolean[];

  constructor(
    private readonly runner: AvrRunner,
    private readonly pins: SevenSegmentPins,
    readonly common: "anode" | "cathode" = "cathode",
  ) {
    const leds = pins.digits.length * SEGMENTS.length + 1;
    this.lit = new Float64Array(leds);
    this.since = this.last = runner.cpu.cycles;
    this.current = this.levels();
    const watched = new Set<string | undefined>([
      ...Object.values(pins.segments),
      ...pins.digits,
      pins.colon?.cln,
      pins.colon?.com,
    ]);
    runner.onArduinoPin((p) => {
      if (watched.has(p)) this.advance();
    });
  }

  /** Whether each LED glows right now: index digit * 8 + segment, then the colon last. */
  private levels(): boolean[] {
    const on = (anode: boolean | undefined, cathode: boolean | undefined) =>
      anode === true && cathode === false;
    const cc = this.common === "cathode";
    const out: boolean[] = [];
    for (const digit of this.pins.digits) {
      const d = drivenLevel(this.runner, digit);
      for (const s of SEGMENTS) {
        const seg = drivenLevel(this.runner, this.pins.segments[s]);
        out.push(cc ? on(seg, d) : on(d, seg));
      }
    }
    const cln = drivenLevel(this.runner, this.pins.colon?.cln);
    const com = drivenLevel(this.runner, this.pins.colon?.com);
    out.push(cc ? on(cln, com) : on(com, cln));
    return out;
  }

  private advance(): void {
    const now = this.runner.cpu.cycles;
    const dt = now - this.last;
    this.current.forEach((on, i) => {
      if (on) this.lit[i]! += dt;
    });
    this.last = now;
    this.current = this.levels();
  }

  /**
   * Duty cycle (0–1) of every LED since the previous sample, then starts a new window.
   * `brightness[d][s]` follows segment order A, B, C, D, E, F, G, DP.
   */
  sample(): { brightness: number[][]; colon: number } {
    this.advance();
    const window = Math.max(1, this.last - this.since);
    const duty = [...this.lit].map((c) => c / window);
    this.lit.fill(0);
    this.since = this.last;
    const n = SEGMENTS.length;
    return {
      brightness: this.pins.digits.map((_, d) => duty.slice(d * n, d * n + n)),
      colon: duty.at(-1) ?? 0,
    };
  }

  /**
   * Segments that look lit to the eye on each digit since the previous sample, as a bitmask
   * (bit 0 = A … bit 6 = G, bit 7 = DP). An LED counts as lit at 2% duty or more, which hides
   * the few-cycle glitches between multiplexing steps.
   */
  digits(threshold = 0.02): { digits: number[]; colon: boolean } {
    const { brightness, colon } = this.sample();
    return {
      digits: brightness.map((segs) =>
        segs.reduce((mask, duty, i) => (duty >= threshold ? mask | (1 << i) : mask), 0),
      ),
      colon: colon >= threshold,
    };
  }
}
