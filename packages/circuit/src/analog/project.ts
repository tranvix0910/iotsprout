/**
 * Bridges a playground project to the analog solver. A project with at least one analog part
 * (transistor, capacitor, regulator, battery...) is solved as one circuit: the board's supply
 * pins become voltage sources, its GPIO pins `McuPin`s, the playground's resistors, LEDs,
 * potentiometers and loads their analog equivalents, and logic-part outputs stiff pin drivers.
 * The result (`AnalogFrame`) tells resolve() which LEDs are lit and what each board input pin
 * reads. Projects without analog parts never reach this file.
 */
import { buildNetlist, pinKey, type Netlist } from "../netlist";
import { partDef } from "../parts";
import type { Behavior } from "../parts/types";
import type { BoardPin, BoardState, PartState, Resolution } from "../resolve";
import type { Part, Project } from "../schema";
import { AnalogError } from "./errors";
import type { Element } from "./element";
import { Capacitor, Inductor } from "./devices/passive";
import { diode, mcuPin, resistor, vsource } from "./factories";
import type { McuPin } from "./mcu";
import { ATMEGA328P, readDigital, type McuPinSpec } from "./mcu";
import { LEDS, LED_LIT_AMPS } from "./models";
import { VOLTMETER_OHMS } from "./parts/catalog";
import { buildPart } from "./parts/types";
import type { Solution } from "./solver";
import { Circuit, Transient, solveDc } from "./solver";

/** What the analog solve says about the project at one moment. */
export interface AnalogFrame {
  /** LEDs lit by current, loads with a signal and meter readings, by part id. */
  parts: Record<string, PartState>;
  /** Digital level each board input pin in the circuit reads. */
  inputs: Partial<Record<BoardPin, boolean>>;
  /** Voltage on each analog board pin in the circuit, rounded to 1 mV. */
  analog: Partial<Record<BoardPin, number>>;
  /** Why the circuit could not be solved; resolve() then keeps its level-based answer. */
  error?: string;
}

/** Transient time step: 0.1 ms resolves RC constants from about 10 ms and audio up to 1 kHz. */
const DT = 1e-4;
/** At most this many steps per call; a longer gap is covered with proportionally larger steps. */
const MAX_STEPS = 2000;
/** Total resistance of a potentiometer or photoresistor divider, Ω. */
const DIVIDER_OHMS = 10e3;
/** Input of a buzzer or servo signal pin, Ω, and the voltage it counts as driven from. */
const LOAD_OHMS = 10e3;
const LOAD_ON_VOLTS = 2.5;
/** Board supply pins and logic-part outputs: stiff sources behind this resistance, Ω. */
const SUPPLY_OHMS = 0.05;
/** Reference from each part of the circuit with no path to the board's ground, Ω. */
const REFERENCE_OHMS = 1e9;

const isClosed = (part: Part, b: Behavior) =>
  b.kind === "link" && !b.ohms && (b.closed ? b.closed(part) : true);

/** True when any part of the project is run by the analog solver. */
export const hasAnalogParts = (project: Project): boolean =>
  project.parts.some((p) => !!partDef(p.type).analog);

/** 3.3 V boards: the RP2040 ones and the ESP32. The rest are 5 V AVRs. */
const LOW_VOLTAGE = new Set(["rp2040", "picow", "nanoconnect", "esp32"]);

/**
 * GPIO electrical figures for a board engine: ATmega328P at 5 V (also used for the ATmega32U4
 * and ATtiny85, whose pins have the same figures), RP2040 at 3.3 V (also used for the ESP32).
 */
function pinSpec(engine: string): McuPinSpec {
  if (!LOW_VOLTAGE.has(engine)) return ATMEGA328P;
  // RP2040 datasheet, GPIO: VIL max 0.8 V, VIH min 2 V at IOVDD 3.3 V; 12-bit ADC at 3.3 V.
  return {
    ...ATMEGA328P,
    vdd: 3.3,
    rOut: 40,
    rPullUp: 50e3,
    vil: 0.8,
    vih: 2,
    adcBits: 12,
    vref: 3.3,
  };
}

/** A meter averages its input over this long before it updates its screen, ms, as a real one does. */
const METER_MS = 200;

interface MeterProbe {
  part: string;
  element: string;
  unit: "V" | "A";
  /** Sum of reading × time in the present window, and its length, ms. */
  sum: number;
  ms: number;
  /** Average of the last full window. */
  shown?: number;
}

interface LedProbe {
  part: string;
  channel?: string;
  element: string;
}

export class AnalogCircuit {
  /** False when the project has nothing for the solver. */
  readonly active: boolean;
  /** Has capacitors, inductors or a signal generator, so time matters. */
  readonly reactive: boolean;
  private readonly circuit = new Circuit();
  private readonly pins = new Map<BoardPin, { pin: McuPin; net: string }>();
  private readonly logicOutputs = new Map<string, McuPin>();
  private readonly leds: LedProbe[] = [];
  private readonly meters: MeterProbe[] = [];
  /** DC points of a circuit without reactive parts, by pin levels, for averaging PWM. */
  private readonly points = new Map<string, Solution>();
  private meteredMs: number;
  private readonly loads: { part: string; signal: string; ground: string }[] = [];
  private spec: McuPinSpec = ATMEGA328P;
  private outputs = new Set<string>();
  private pullups = new Set<string>();
  private levels = new Map<string, boolean>();
  /** Logic part outputs from the latest frame, kept so every transient step drives them. */
  private driven: Record<string, boolean> = {};
  private previous = new Map<BoardPin, 0 | 1>();
  private transient: Transient | undefined;
  private last: Solution | undefined;
  /** Why the circuit could not be built (a bad prop, a short): kept until it is rebuilt. */
  private failure: string | undefined;
  /** Why the last transient step failed: reported by the next frame, then retried. */
  private stepError: string | undefined;
  /** Simulated time, ms, a fresh transient starts at (after a failed step, from its DC point). */
  private restartMs: number;

  /**
   * `startMs`: simulated time the circuit starts at, when it is rebuilt during a run (a button
   * changed the wiring). It starts from its DC operating point there.
   */
  constructor(project: Project, startMs = 0) {
    this.restartMs = startMs;
    this.meteredMs = startMs;
    const net = buildNetlist(project, isClosed);
    const grounds = groundNets(project, net);
    const name = (part: string, pin: string) => {
      const id = net.netOf.get(pinKey({ part, pin }));
      return id === undefined ? undefined : grounds.has(id) ? "0" : `n${id}`;
    };
    const connected = (part: string, pin: string) => {
      const id = net.netOf.get(pinKey({ part, pin }));
      return id !== undefined && (grounds.has(id) || (net.nets[id]?.pins.length ?? 0) > 1);
    };
    const add = <T extends Element>(e: T): T => this.circuit.add(e);
    const supplied = new Map<string, { pin: string; volts: number }>();
    let analogParts = 0;
    let reactive = false;

    const addPart = (part: Project["parts"][number]): void => {
      const def = partDef(part.type);
      const node = (pin: string) => (connected(part.id, pin) ? name(part.id, pin) : undefined);
      if (def.board) {
        this.spec = pinSpec(def.board.engine);
        for (const pin of def.pins) {
          const n = node(pin.name);
          if (n === undefined) continue;
          const volts = def.board.supply(pin.name);
          if (volts !== undefined) {
            // A supply pin on ground, or two supplies of different voltage on one net, is a
            // short the real board would not survive; the same supply twice is just one net.
            const other = supplied.get(n);
            if (n === "0" || (other && other.volts !== volts)) {
              const to = n === "0" ? "GND" : `${other!.pin} (${other!.volts} V)`;
              throw new AnalogError(
                "invalid",
                `Short circuit: ${pin.name} (${volts} V) is wired straight to ${to}`,
              );
            }
            if (!other) {
              add(vsource(`${part.id}:${pin.name}`, n, "0", volts, SUPPLY_OHMS));
              supplied.set(n, { pin: pin.name, volts });
            }
            continue;
          }
          if (n === "0") continue;
          const sim = def.board.simPin(pin.name);
          if (sim && !this.pins.has(sim))
            this.pins.set(sim, {
              pin: add(mcuPin(`${part.id}:${sim}`, n, { mode: "input" }, this.spec)),
              net: n,
            });
        }
        return;
      }
      if (def.analog) {
        analogParts++;
        if (def.analog.type === "signal-generator") reactive = true;
        for (const e of buildPart(def.analog, part.id, part.props, node)) {
          if (def.analog.meter)
            this.meters.push({
              part: part.id,
              element: e.id,
              unit: def.analog.meter,
              sum: 0,
              ms: 0,
            });
          if (e instanceof Capacitor || e instanceof Inductor) reactive = true;
          add(e);
        }
        return;
      }
      if (def.logic) {
        for (const out of def.logic().outputs) {
          const n = node(out);
          if (n === undefined || n === "0") continue;
          const key = pinKey({ part: part.id, pin: out });
          const drive = add(mcuPin(key, n, { mode: "input" }, { ...this.spec, rOut: SUPPLY_OHMS }));
          this.logicOutputs.set(key, drive);
        }
        return;
      }
      def.behaviors.forEach((b, k) => {
        const id = `${part.id}#${k}`;
        if (b.kind === "link" && b.ohms) {
          const [a, c] = [node(b.a), node(b.b)];
          if (a !== undefined && c !== undefined)
            add(resistor(id, a, c, Math.max(1e-3, b.ohms(part))));
        } else if (b.kind === "diode") {
          const [a, c] = [node(b.anode), node(b.cathode)];
          if (a === undefined || c === undefined) return;
          const color = typeof part.props.color === "string" ? part.props.color : "red";
          add(diode(id, a, c, LEDS[b.channel ?? color] ?? LEDS[color] ?? LEDS.red!));
          this.leds.push({ part: part.id, element: id, ...(b.channel && { channel: b.channel }) });
        } else if (b.kind === "divider") {
          const [lo, hi, out] = [node(b.low), node(b.high), node(b.out)];
          if (out === undefined) return;
          const ratio = Math.min(1, Math.max(0, b.ratio(part)));
          const ohms = (r: number) => Math.max(1, DIVIDER_OHMS * r);
          if (hi !== undefined) add(resistor(`${id}h`, hi, out, ohms(1 - ratio)));
          if (lo !== undefined) add(resistor(`${id}l`, out, lo, ohms(ratio)));
        } else if (b.kind === "load") {
          const [s, g] = [node(b.signal), node(b.ground)];
          if (s === undefined || g === undefined) return;
          add(resistor(id, s, g, LOAD_OHMS));
          this.loads.push({ part: part.id, signal: s, ground: g });
        }
      });
    };

    for (const part of project.parts) {
      try {
        addPart(part);
      } catch (e) {
        // A bad prop (capacitance 0) fails this part only; resolve() keeps its answer.
        const m = message(e);
        this.failure ??= m.startsWith(part.id) ? m : `${part.id}: ${m}`;
      }
    }
    this.reactive = reactive;
    this.active = analogParts > 0 && this.circuit.elements.length > 0;
    if (this.active && !this.failure) this.reference();
  }

  /**
   * A battery circuit wired to nothing else has no ground. Each node the solver reports as
   * floating gets a 1 GΩ reference to ground (1 nA per volt), so it solves like a real circuit
   * on the bench; a node with no path at all to the rest of its circuit reads 0 V.
   */
  private reference(): void {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        solveDc(this.circuit);
        return;
      } catch (e) {
        if (!(e instanceof AnalogError) || e.code !== "floating" || !e.nodes) {
          this.failure = message(e);
          return;
        }
        for (const n of e.nodes) this.circuit.add(resistor(`ref:${n}`, n, "0", REFERENCE_OHMS));
      }
    }
  }

  /** The sketch's pin modes changed. */
  modes(modes: { outputs: readonly string[]; pullups?: readonly string[] }, ms: number): void {
    this.advance(ms);
    this.outputs = new Set(modes.outputs);
    this.pullups = new Set(modes.pullups ?? []);
    this.points.clear();
  }

  /** A board pin changed level at simulated time `ms`: the circuit runs up to it first. */
  pin(pin: string, high: boolean, ms: number): void {
    this.advance(ms);
    this.levels.set(pin, high);
  }

  private drive(levels: (pin: BoardPin) => boolean, driven: Record<string, boolean> = {}): void {
    for (const [sim, { pin }] of this.pins) {
      if (this.outputs.has(sim)) pin.setDrive({ mode: "output", level: levels(sim) ? 1 : 0 });
      else if (this.pullups.has(sim)) pin.setDrive({ mode: "input-pullup" });
      else pin.setDrive({ mode: "input" });
    }
    for (const [key, pin] of this.logicOutputs) {
      const level = driven[key];
      pin.setDrive(
        level === undefined ? { mode: "input" } : { mode: "output", level: level ? 1 : 0 },
      );
    }
  }

  /** What a meter reads in one solution: volts across it, or amps through it. */
  private raw(m: MeterProbe, sol: Solution): number {
    return m.unit === "V" ? sol.i(m.element) * VOLTMETER_OHMS : sol.i(m.element);
  }

  /** Adds `ms` of one solution to each meter's average. */
  private meter(sol: Solution, ms: number): void {
    for (const m of this.meters) {
      m.sum += this.raw(m, sol) * ms;
      m.ms += ms;
      if (m.ms < METER_MS) continue;
      m.shown = m.sum / m.ms;
      m.sum = m.ms = 0;
    }
  }

  /** Meters in a circuit without reactive parts: the DC point of the pin levels held until `ms`. */
  private meterDc(ms: number): void {
    const held = ms - this.meteredMs;
    if (!this.meters.length || held <= 0) return;
    this.meteredMs = ms;
    const key = [...this.pins.keys()]
      .map((p) => (this.levels.get(p) ? 1 : 0))
      .concat([...this.logicOutputs.keys()].map((k) => (this.driven[k] ? 1 : 0)))
      .join("");
    try {
      let sol = this.points.get(key);
      if (!sol) {
        this.drive((p) => !!this.levels.get(p), this.driven);
        sol = solveDc(this.circuit);
        this.points.set(key, sol);
      }
      this.meter(sol, held);
    } catch {
      // The frame solves the same circuit and reports why it cannot be solved.
    }
  }

  /** Steps a reactive circuit up to simulated time `ms` with the pin levels as they are. */
  private advance(ms: number): void {
    if (!this.active || this.failure) return;
    if (!this.reactive) return this.meterDc(ms);
    this.drive((p) => !!this.levels.get(p), this.driven);
    try {
      if (!this.transient) {
        this.transient = new Transient(this.circuit);
        this.transient.time = this.restartMs / 1000;
      }
      const sim = this.transient;
      const target = ms / 1000;
      const gap = target - sim.time;
      if (gap <= 1e-9) {
        this.last ??= sim.step(1e-9);
        return;
      }
      const dt = Math.max(DT, gap / MAX_STEPS);
      while (target - sim.time > 1e-9) {
        const step = Math.min(dt, target - sim.time);
        this.last = sim.step(step);
        this.meter(this.last, step * 1000);
      }
    } catch (e) {
      // Not sticky: the next step starts over from the DC operating point at `ms`.
      this.stepError ??= message(e);
      this.transient = undefined;
      this.last = undefined;
      this.restartMs = ms;
    }
  }

  /**
   * The circuit at simulated time `ms`. A reactive circuit is stepped there from the last
   * call, following every pin edge in order; any other circuit is solved for its DC point with
   * the board's present outputs (a PWM pin counts as HIGH, as in resolve()).
   */
  frame(ms: number, board: BoardState): AnalogFrame {
    const empty: AnalogFrame = { parts: {}, inputs: {}, analog: {} };
    if (!this.active) return empty;
    let sol: Solution | undefined;
    if (!this.failure) {
      try {
        if (this.reactive) {
          // Up to `ms` the logic outputs were as last reported; from `ms` on they are new.
          this.advance(ms);
          this.driven = board.driven ?? {};
          this.drive((p) => !!this.levels.get(p), this.driven);
          sol = this.last;
        } else {
          this.advance(ms);
          this.driven = board.driven ?? {};
          return this.dcFrame(board);
        }
      } catch (e) {
        this.stepError ??= message(e);
      }
    }
    const error = this.failure ?? this.stepError;
    this.stepError = undefined;
    if (error || !sol) return { ...empty, error: error ?? "not solved" };
    return this.read(sol);
  }

  /** The DC operating point with the board's present outputs, even for a reactive circuit. */
  dcFrame(board: BoardState): AnalogFrame {
    const empty: AnalogFrame = { parts: {}, inputs: {}, analog: {} };
    if (!this.active) return empty;
    if (this.failure) return { ...empty, error: this.failure };
    try {
      this.drive((p) => !!board.outputs[p], board.driven);
      return this.read(solveDc(this.circuit));
    } catch (e) {
      return { ...empty, error: message(e) };
    }
  }

  private read(sol: Solution): AnalogFrame {
    const out: AnalogFrame = { parts: {}, inputs: {}, analog: {} };
    for (const led of this.leds) {
      const lit = sol.i(led.element) > LED_LIT_AMPS;
      const state = (out.parts[led.part] ??= {});
      if (led.channel) state.channels = { ...state.channels, [led.channel]: lit };
      else state.lit = lit;
    }
    for (const m of this.meters)
      (out.parts[m.part] ??= {}).reading = m.shown ?? (m.ms ? m.sum / m.ms : this.raw(m, sol));
    for (const load of this.loads)
      (out.parts[load.part] ??= {}).active =
        sol.v(load.signal) - sol.v(load.ground) > LOAD_ON_VOLTS;
    for (const [sim, { net }] of this.pins) {
      if (this.outputs.has(sim) || sol.floating.includes(net)) continue;
      const volts = sol.v(net);
      const level = readDigital(volts, this.spec, this.previous.get(sim) ?? 0);
      this.previous.set(sim, level);
      out.inputs[sim] = level === 1;
      if (sim.startsWith("A")) out.analog[sim] = Math.round(Math.max(0, volts) * 1000) / 1000;
    }
    return out;
  }
}

/** Nets holding a board ground pin. */
function groundNets(project: Project, net: Netlist): Set<number> {
  const ids = new Set<number>();
  for (const part of project.parts) {
    const def = partDef(part.type);
    if (!def.board) continue;
    for (const pin of def.pins) {
      const id = net.netOf.get(pinKey({ part: part.id, pin: pin.name }));
      if (pin.kind === "ground" && id !== undefined) ids.add(id);
    }
  }
  return ids;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The DC answer for a project and the board's present outputs (grader, tests, editor). */
export function solveAnalog(project: Project, board: BoardState): AnalogFrame | undefined {
  const c = new AnalogCircuit(project);
  if (!c.active) return undefined;
  c.modes(
    {
      outputs: Object.keys(board.outputs).filter((p) => board.outputs[p as BoardPin] !== undefined),
      pullups: board.pullups ?? [],
    },
    0,
  );
  // DC operating point even for reactive circuits: capacitors charged, inductors steady.
  return c.dcFrame(board);
}

/** Lays the analog answer over resolve()'s level-based one. */
export function mergeAnalog(r: Resolution, f: AnalogFrame): Resolution {
  if (f.error) return { ...r, analogError: f.error };
  const parts = { ...r.parts };
  for (const [id, s] of Object.entries(f.parts))
    parts[id] = {
      ...parts[id],
      ...s,
      ...(s.channels && { channels: { ...parts[id]?.channels, ...s.channels } }),
    };
  return {
    ...r,
    parts,
    inputs: { ...r.inputs, ...f.inputs },
    analog: { ...r.analog, ...f.analog },
  };
}
