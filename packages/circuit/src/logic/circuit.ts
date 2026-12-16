import { pinKey } from "../netlist";
import { partDef } from "../parts";
import { directNetlist, type BoardPin } from "../resolve";
import type { Project } from "../schema";
import { LogicSim } from "./engine";

/** Simulated ms → logic engine ns. */
const NS_PER_MS = 1e6;
/** Time given to the logic after the last input change: 100 gate delays. */
const SETTLE_NS = 1000;

/**
 * The logic parts of a project (gates, flip-flops, 74HC chips) in one LogicSim, wired by the
 * project's direct nets (wires and breadboard strips). The board drives it: supply pins, ground
 * and every pin the sketch sets as an output, change by change in simulated time, so clocked
 * chips see each edge in order (a 74HC595 fed by shiftOut). `outputs()` gives what the logic
 * parts drive, for resolve()'s `driven`, so their outputs light LEDs and reach board inputs.
 *
 * Inputs a logic part takes from switches or dividers are not modelled: an input pin reads only
 * board pins, supplies and other logic outputs; anything else floats ("x").
 */
export class LogicCircuit {
  private readonly sim = new LogicSim();
  /** Board simulator pin ("D13") → net name, for pins wired to anything. */
  private readonly boardNets = new Map<string, string>();
  /** Output pins of logic parts: pin key → net name. */
  private readonly outputPins: [string, string][] = [];
  private outputs_ = new Set<string>();
  private pullups = new Set<string>();
  private levels = new Map<string, boolean>();
  /** Nets tied to a supply pin or ground; board pins on them cannot change them. */
  private readonly fixed = new Set<string>();
  /** Whether the project has any logic part; without one there is nothing to run. */
  readonly active: boolean;

  constructor(project: Project) {
    const net = directNetlist(project);
    const nameOf = (part: string, pin: string) => `n${net.netOf.get(pinKey({ part, pin }))}`;
    let active = false;
    for (const part of project.parts) {
      const def = partDef(part.type);
      if (def.board) {
        for (const pin of def.pins) {
          const name = nameOf(part.id, pin.name);
          if (pin.kind === "ground" || def.board.supply(pin.name)) {
            // Each supply pin is its own source, so a 5V pin wired to GND reads unknown.
            this.sim.drive(name, pin.kind === "ground" ? 0 : 1, 0, `${part.id}:${pin.name}`);
            this.fixed.add(name);
          }
          const sim = def.board.simPin(pin.name);
          if (sim) this.boardNets.set(sim, name);
        }
        continue;
      }
      if (!def.logic) continue;
      active = true;
      const comp = def.logic();
      this.sim.add(
        part.id,
        comp,
        Object.fromEntries(def.pins.map((p) => [p.name, nameOf(part.id, p.name)])),
      );
      for (const out of comp.outputs)
        this.outputPins.push([pinKey({ part: part.id, pin: out }), nameOf(part.id, out)]);
    }
    this.active = active;
    this.sim.settle();
  }

  /** The sketch's pin modes changed: outputs drive their last level, other pins let go. */
  modes(modes: { outputs: readonly string[]; pullups?: readonly string[] }, ms: number): void {
    this.outputs_ = new Set(modes.outputs);
    this.pullups = new Set(modes.pullups ?? []);
    for (const pin of this.boardNets.keys()) this.drivePin(pin, ms);
  }

  /** A board pin changed level at simulated time `ms`. */
  pin(pin: string, high: boolean, ms: number): void {
    this.levels.set(pin, high);
    if (this.boardNets.has(pin)) this.drivePin(pin, ms);
  }

  private drivePin(pin: string, ms: number): void {
    const net = this.boardNets.get(pin)!;
    if (this.fixed.has(net)) return;
    const t = Math.max(this.sim.now, ms * NS_PER_MS);
    this.sim.run(t);
    // The board pin name is the source id: two outputs on one net that disagree give "x".
    if (this.outputs_.has(pin)) this.sim.drive(net, this.levels.get(pin) ? 1 : 0, t, pin);
    else if (this.pullups.has(pin)) {
      this.sim.drive(net, "z", t, pin);
      this.sim.pull(net, 1);
    } else this.sim.drive(net, "z", t, pin);
  }

  /**
   * Runs the logic up to simulated time `ms` plus 1 µs (so the last edge has propagated through
   * any chain of parts) and returns each logic output that is 0 or 1.
   */
  outputs(ms = 0): Record<string, boolean> {
    this.sim.run(Math.max(this.sim.now, ms * NS_PER_MS) + SETTLE_NS);
    const out: Record<string, boolean> = {};
    for (const [key, net] of this.outputPins) {
      const level = this.sim.level(net);
      if (level === 0 || level === 1) out[key] = level === 1;
    }
    return out;
  }

  /** Level of the net on a board pin, for tests and the canvas. */
  boardPin(pin: BoardPin): "0" | "1" | "x" | "z" {
    const net = this.boardNets.get(pin);
    return net ? (String(this.sim.level(net)) as "0" | "1" | "x" | "z") : "z";
  }
}
