import { hcLevel, type Logic } from "./values";

/** Propagation delay every component gets unless `add` is given another one. */
export const GATE_DELAY_NS = 10;
/** Events one run() or settle() call may process before it gives up (a free-running loop). */
export const MAX_EVENTS = 1_000_000;

/** What a component sees of its input pins when it is evaluated. */
export interface PinReader {
  level(pin: string): Logic;
  /** Voltage on the pin: the analog source's, VCC or 0 V for a digital level, else undefined. */
  volts(pin: string): number | undefined;
  readonly vcc: number;
}

/**
 * Something the simulator evaluates: gates, flip-flops, chips. `evaluate` runs whenever an input
 * net changes and returns the value of every output. Stateful parts keep their state in the
 * closure, so one component instance must be added once only.
 */
export interface Component {
  readonly inputs: readonly string[];
  readonly outputs: readonly string[];
  evaluate(io: PinReader): Record<string, Logic>;
}

interface Instance {
  id: string;
  comp: Component;
  pins: Record<string, string>;
  delay: number;
  /** Last value scheduled on each output, so a repeat is not queued twice. */
  scheduled: Map<string, Logic>;
}

interface NetState {
  /** Driver key ("src:<source>" from outside, "out:<id>.<pin>" for a component) → value. "z" removes it. */
  drivers: Map<string, Logic>;
  pull?: 0 | 1;
  /** Voltage of each outside source that drives the net with an analog value. */
  analog: Map<string, number>;
  level: Logic;
  readers: Set<Instance>;
}

interface Event {
  t: number;
  seq: number;
  net: string;
  driver: string;
  value: Logic;
  volts?: number;
}

/** Source id of outside drives that do not name one. */
const EXT = "ext";

export interface RunResult {
  /** Nothing left to do: no queued events and no component waiting to be evaluated. */
  settled: boolean;
  /** Stopped because the event budget ran out (an oscillating circuit). */
  budgetHit: boolean;
}

/**
 * Event-driven digital simulator. Nets are named by strings; components drive them after their
 * delay (transport delay). Several drivers that disagree make a net unknown; no driver leaves it
 * floating unless a pull resistor sets it. Time is in nanoseconds.
 */
export class LogicSim {
  readonly vcc: number;
  now = 0;
  private readonly maxEvents: number;
  private nets = new Map<string, NetState>();
  private ids = new Set<string>();
  private dirty = new Set<Instance>();
  private queue: Event[] = [];
  private seq = 0;
  private watchers: ((net: string, level: Logic, t: number) => void)[] = [];

  constructor(opts: { vcc?: number; maxEvents?: number } = {}) {
    this.vcc = opts.vcc ?? 5;
    this.maxEvents = opts.maxEvents ?? MAX_EVENTS;
  }

  /** Place a component, mapping its pin names to net names. Unmapped inputs float. */
  add(id: string, comp: Component, pins: Record<string, string>, delay = GATE_DELAY_NS): void {
    if (!(delay > 0)) throw new Error("delay must be positive, or feedback loops never advance");
    if (this.ids.has(id)) throw new Error(`duplicate component id ${id}`);
    this.ids.add(id);
    const inst: Instance = { id, comp, pins, delay, scheduled: new Map() };
    for (const p of comp.inputs) if (pins[p] !== undefined) this.net(pins[p]).readers.add(inst);
    for (const p of comp.outputs) if (pins[p] !== undefined) this.net(pins[p]);
    this.dirty.add(inst);
  }

  /**
   * Drive a net from outside (a board pin, a switch) from time `at`. "z" releases it. Each
   * `source` is a separate driver, so two sources that disagree make the net unknown.
   */
  drive(net: string, value: Logic, at = this.now, source = EXT): void {
    this.schedule(net, value, at, undefined, source);
  }

  /** Drive a net with a voltage from outside; digital inputs read it with 74HC thresholds. */
  driveVolts(net: string, volts: number, at = this.now, source = EXT): void {
    this.schedule(net, hcLevel(volts, this.vcc), at, volts, source);
  }

  /** A pull resistor: sets the net while no driver does. */
  pull(net: string, value: 0 | 1): void {
    const n = this.net(net);
    n.pull = value;
    this.update(net, n, this.now);
  }

  level(net: string): Logic {
    return this.nets.get(net)?.level ?? "z";
  }

  /** Called on every net level change, with the time it happened. */
  watch(fn: (net: string, level: Logic, t: number) => void): void {
    this.watchers.push(fn);
  }

  /** Process everything up to and including time `until`, then move `now` there. */
  run(until: number, maxEvents = this.maxEvents): RunResult {
    let events = 0;
    for (;;) {
      if (this.dirty.size) this.evaluateDirty();
      const next = this.queue[0];
      if (!next || next.t > until) break;
      if (events >= maxEvents) return { settled: false, budgetHit: true };
      this.now = next.t;
      while (this.queue[0]?.t === this.now) {
        this.apply(this.pop());
        events++;
      }
    }
    if (Number.isFinite(until) && until > this.now) this.now = until;
    return { settled: this.queue.length === 0, budgetHit: false };
  }

  /** Run until nothing changes any more, or `maxEvents` events have passed. */
  settle(maxEvents = this.maxEvents): RunResult {
    return this.run(Infinity, maxEvents);
  }

  private net(name: string): NetState {
    let n = this.nets.get(name);
    if (!n) {
      n = { drivers: new Map(), analog: new Map(), level: "z", readers: new Set() };
      this.nets.set(name, n);
    }
    return n;
  }

  private schedule(
    net: string,
    value: Logic,
    at: number,
    volts: number | undefined,
    source: string,
  ): void {
    if (at < this.now) throw new Error(`cannot drive ${net} at ${at} ns, now is ${this.now} ns`);
    const ev: Event = { t: at, seq: this.seq++, net, driver: `src:${source}`, value, volts };
    // An external drive at the current time takes effect at once, so level() reflects it.
    if (at === this.now) this.apply(ev);
    else this.push(ev);
  }

  private apply(ev: Event): void {
    const n = this.net(ev.net);
    const before = n.analog.get(ev.driver);
    if (ev.value === "z") n.drivers.delete(ev.driver);
    else n.drivers.set(ev.driver, ev.value);
    if (ev.value !== "z" && ev.volts !== undefined) n.analog.set(ev.driver, ev.volts);
    else n.analog.delete(ev.driver);
    // A new voltage at the same level still re-evaluates readers (a Schmitt input moves).
    this.update(ev.net, n, ev.t, before !== n.analog.get(ev.driver));
  }

  private update(name: string, n: NetState, t: number, force = false): void {
    let level: Logic = "z";
    for (const v of n.drivers.values()) level = level === "z" || level === v ? v : "x";
    if (level === "z" && n.pull !== undefined) level = n.pull;
    if (level === n.level && !force) return;
    const changed = level !== n.level;
    n.level = level;
    for (const r of n.readers) this.dirty.add(r);
    if (changed) for (const w of this.watchers) w(name, level, t);
  }

  private evaluateDirty(): void {
    const batch = [...this.dirty];
    this.dirty.clear();
    for (const inst of batch) {
      const reader: PinReader = {
        vcc: this.vcc,
        level: (pin) => this.level(inst.pins[pin] ?? ""),
        volts: (pin) => {
          const n = this.nets.get(inst.pins[pin] ?? "");
          if (!n) return undefined;
          if (n.drivers.size === 1) {
            const [only] = n.drivers.keys();
            const v = n.analog.get(only!);
            if (v !== undefined) return v;
          }
          return n.level === 1 ? this.vcc : n.level === 0 ? 0 : undefined;
        },
      };
      const out = inst.comp.evaluate(reader);
      for (const pin of inst.comp.outputs) {
        const net = inst.pins[pin];
        if (net === undefined) continue;
        const v = out[pin] ?? "x";
        if ((inst.scheduled.get(pin) ?? "z") === v) continue;
        inst.scheduled.set(pin, v);
        this.push({
          t: this.now + inst.delay,
          seq: this.seq++,
          net,
          driver: `out:${inst.id}.${pin}`,
          value: v,
        });
      }
    }
  }

  // Binary min-heap on (t, seq), so events at one time apply in the order they were queued.
  private less(a: Event, b: Event) {
    return a.t < b.t || (a.t === b.t && a.seq < b.seq);
  }

  private push(ev: Event): void {
    const q = this.queue;
    q.push(ev);
    for (let i = q.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (!this.less(q[i]!, q[p]!)) break;
      [q[i], q[p]] = [q[p]!, q[i]!];
      i = p;
    }
  }

  private pop(): Event {
    const q = this.queue;
    const top = q[0]!;
    const last = q.pop()!;
    if (q.length) {
      q[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < q.length && this.less(q[l]!, q[m]!)) m = l;
        if (r < q.length && this.less(q[r]!, q[m]!)) m = r;
        if (m === i) break;
        [q[i], q[m]] = [q[m]!, q[i]!];
        i = m;
      }
    }
    return top;
  }
}
