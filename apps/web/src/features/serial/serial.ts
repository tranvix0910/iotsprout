/** Most lines the serial monitor keeps. Older lines are dropped. */
export const MAX_LINES = 20_000;

/**
 * Serial output split into lines. Text arrives in arbitrary chunks, so the last line stays
 * open until its newline comes.
 */
export class SerialLog {
  lines: string[] = [];
  /** The unfinished last line. */
  partial = "";
  /** Total complete lines ever received, including dropped ones. */
  count = 0;

  constructor(private readonly max = MAX_LINES) {}

  /** Adds text and returns the lines it completed. */
  append(text: string): string[] {
    const parts = (this.partial + text).split(/\r?\n/);
    this.partial = parts.pop() ?? "";
    // A lone "\r" at a chunk end may be half of "\r\n"; it is stripped when the "\n" arrives.
    const done = parts.map((l) => l.replace(/\r$/, ""));
    if (done.length) {
      this.lines.push(...done);
      this.count += done.length;
      if (this.lines.length > this.max) this.lines.splice(0, this.lines.length - this.max);
    }
    return done;
  }

  clear(): void {
    this.lines = [];
    this.partial = "";
    this.count = 0;
  }

  text(): string {
    const body = this.lines.join("\n");
    return this.partial ? (body ? `${body}\n${this.partial}` : this.partial) : body;
  }
}

/** Line endings the monitor can add to what the user sends, like the Arduino IDE. */
export const LINE_ENDINGS = {
  none: "",
  newline: "\n",
  carriage: "\r",
  both: "\r\n",
} as const;
export type LineEnding = keyof typeof LINE_ENDINGS;

/**
 * Values of one plotter line, the way the Arduino serial plotter reads them: numbers
 * separated by commas, spaces or tabs, each optionally named ("temp:21.5"). Unnamed values
 * are named by position ("1", "2", …). Returns undefined for a line with no numbers.
 */
export function parsePlotLine(line: string): { name: string; value: number }[] | undefined {
  const fields = line
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  const out: { name: string; value: number }[] = [];
  for (const [i, field] of fields.entries()) {
    const m = /^(?:([^:]+):)?(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)$/.exec(field);
    if (!m) return undefined; // text lines are not plotted
    out.push({ name: m[1] ?? String(i + 1), value: Number(m[2]) });
  }
  return out.length ? out : undefined;
}

/** Rolling window of plotted samples per series. */
export class PlotData {
  series = new Map<string, number[]>();
  /** Samples seen, so the x axis keeps moving after old points drop off. */
  samples = 0;

  constructor(readonly window = 500) {}

  add(values: { name: string; value: number }[]): void {
    for (const { name, value } of values) {
      let s = this.series.get(name);
      if (!s) {
        // A new series starts empty up to now, so all series stay aligned on x.
        s = new Array<number>(Math.min(this.samples, this.window)).fill(Number.NaN);
        this.series.set(name, s);
      }
      s.push(value);
    }
    this.samples++;
    for (const [name, s] of this.series) {
      if (!values.some((v) => v.name === name)) s.push(Number.NaN);
      if (s.length > this.window) s.splice(0, s.length - this.window);
    }
  }

  /** Smallest and largest value on screen, padded so a flat line is not on the edge. */
  range(): [number, number] {
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of this.series.values())
      for (const v of s)
        if (Number.isFinite(v)) {
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
    if (lo === Infinity) return [0, 1];
    if (lo === hi) return [lo - 1, hi + 1];
    const pad = (hi - lo) * 0.05;
    return [lo - pad, hi + pad];
  }

  clear(): void {
    this.series.clear();
    this.samples = 0;
  }
}
