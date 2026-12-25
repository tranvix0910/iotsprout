/**
 * Turns a circuit plus the board's pin outputs into what each part shows (LED lit, buzzer on)
 * and what each board input pin reads.
 *
 * This is a level-based model for beginner circuits, not SPICE:
 * - A net is driven by a board output, a supply pin (5V, 3.3V, VIN), ground or a logic part's
 *   output. Closed switches
 *   and wires join nets directly; resistors pass a level through but lose to a direct drive.
 * - An LED lights when its anode reaches a HIGH source and its cathode reaches ground, through
 *   wires, closed switches and resistors.
 * - Voltage dividers (potentiometer, photoresistor) give an analog voltage on their output pin.
 *
 * A project with analog parts (transistors, capacitors, regulators...) is also solved as a real
 * circuit (analog/project.ts), and that answer replaces the level-based one where it has one.
 */
import { hasAnalogParts, mergeAnalog, solveAnalog, type AnalogFrame } from "./analog/project";
import { buildNetlist, pinKey, type Netlist } from "./netlist";
import { partDef } from "./parts";
import type { Behavior } from "./parts/types";
import type { Part, Project } from "./schema";

export type BoardPin = `D${number}` | `A${number}`;

export interface BoardState {
  /** Output level of each board pin the sketch drives. Pins not listed are inputs. */
  outputs: Partial<Record<BoardPin, boolean>>;
  /** Pins configured INPUT_PULLUP. They read HIGH unless pulled low. */
  pullups?: BoardPin[];
  /**
   * Output pins of logic parts (gates, flip-flops, 74HC chips) by pin key ("u1:QA"), from
   * LogicCircuit. They drive their nets like board outputs.
   */
  driven?: Record<string, boolean>;
  /**
   * The analog solve for this moment, from a running AnalogCircuit. Without it, a project with
   * analog parts is solved at its DC operating point.
   */
  analog?: AnalogFrame;
}

export type Level = "high" | "low" | "floating";

export interface PartState {
  /** LEDs: lit or not. RGB LEDs report each channel. */
  lit?: boolean;
  channels?: Record<string, boolean>;
  /** Buzzer and servo: whether their signal pin is driven and their ground is connected. */
  active?: boolean;
  /** Meters: volts across a voltmeter, amps through an ammeter. */
  reading?: number;
}

export interface Resolution {
  parts: Record<string, PartState>;
  /** What the sketch sees on each board pin that is not an output. */
  inputs: Partial<Record<BoardPin, boolean>>;
  /** Voltage on analog pins fed by a divider. */
  analog: Partial<Record<BoardPin, number>>;
  /** Level of every net in the direct netlist (wires and closed switches only). */
  netLevels: Level[];
  /** Set when the project has analog parts and the solver could not solve it. */
  analogError?: string;
}

const behaviors = (part: Part) => partDef(part.type).behaviors;
const isClosed = (part: Part, b: Behavior) =>
  b.kind === "link" && !b.ohms && (b.closed ? b.closed(part) : true);
const isResistive = (b: Behavior) => b.kind === "link" && !!b.ohms;

/** Nets joined by wires and closed switches. Resistors keep their two ends apart. */
export function directNetlist(project: Project): Netlist {
  return buildNetlist(project, (part, b) => isClosed(part, b));
}

/** Like directNetlist, but resistors also join their ends (used to trace current paths). */
export function conductiveNetlist(project: Project): Netlist {
  return buildNetlist(project, (part, b) => isClosed(part, b) || isResistive(b));
}

interface Sources {
  high: Set<number>;
  low: Set<number>;
}

function drivenNets(project: Project, net: Netlist, board: BoardState): Sources {
  const high = new Set<number>();
  const low = new Set<number>();
  for (const part of project.parts) {
    const { board: bd, pins } = partDef(part.type);
    if (!bd) continue;
    for (const pin of pins) {
      const id = net.netOf.get(pinKey({ part: part.id, pin: pin.name }));
      if (id === undefined) continue;
      if (pin.kind === "ground") low.add(id);
      else if (bd.supply(pin.name)) high.add(id);
      const sim = bd.simPin(pin.name);
      const out = sim && board.outputs[sim];
      if (out === true) high.add(id);
      if (out === false) low.add(id);
    }
    // power pins of other parts do not drive; only the board supplies power
  }
  for (const [key, level] of Object.entries(board.driven ?? {})) {
    const id = net.netOf.get(key);
    if (id !== undefined) (level ? high : low).add(id);
  }
  return { high, low };
}

function levelOf(id: number, s: Sources): Level {
  // A net tied to both is a short; report it as low (the output loses) and let checks warn.
  if (s.low.has(id)) return "low";
  if (s.high.has(id)) return "high";
  return "floating";
}

export function resolve(project: Project, board: BoardState): Resolution {
  const levels = resolveLevels(project, board);
  if (!board.analog && !hasAnalogParts(project)) return levels;
  const frame = board.analog ?? solveAnalog(project, board);
  return frame ? mergeAnalog(levels, frame) : levels;
}

function resolveLevels(project: Project, board: BoardState): Resolution {
  const direct = directNetlist(project);
  const conductive = conductiveNetlist(project);
  const dSrc = drivenNets(project, direct, board);
  const cSrc = drivenNets(project, conductive, board);

  const netLevels = direct.nets.map((n) => levelOf(n.id, dSrc));
  const parts: Record<string, PartState> = {};
  const analog: Partial<Record<BoardPin, number>> = {};
  const at = (net: Netlist, part: Part, pin: string) =>
    net.netOf.get(pinKey({ part: part.id, pin })) ?? -1;

  const reachesHigh = (part: Part, pin: string) => cSrc.high.has(at(conductive, part, pin));
  const reachesGround = (part: Part, pin: string) => cSrc.low.has(at(conductive, part, pin));
  // A pin is driven high if its own net is high, or (when undriven) a resistor path reaches a
  // HIGH source and no ground. This keeps an LED off when its anode is pulled to ground.
  const anodeHigh = (part: Part, pin: string) => {
    const level = levelOf(at(direct, part, pin), dSrc);
    return (
      level === "high" ||
      (level === "floating" && reachesHigh(part, pin) && !reachesGround(part, pin))
    );
  };

  for (const part of project.parts) {
    const state: PartState = {};
    for (const b of behaviors(part)) {
      if (b.kind === "diode") {
        const on =
          anodeHigh(part, b.anode) &&
          reachesGround(part, b.cathode) &&
          !reachesHigh(part, b.cathode);
        if (b.channel) state.channels = { ...state.channels, [b.channel]: on };
        else state.lit = on;
      } else if (b.kind === "load") {
        const on = anodeHigh(part, b.signal) && reachesGround(part, b.ground);
        if (b.channel) state.channels = { ...state.channels, [b.channel]: on };
        else state.active = on;
      } else if (b.kind === "divider") {
        const powered = reachesHigh(part, b.high) && reachesGround(part, b.low);
        const volts = powered ? 5 * Math.min(1, Math.max(0, b.ratio(part))) : 0;
        for (const pin of boardPinsOn(project, direct, at(direct, part, b.out)))
          analog[pin] = volts;
      }
    }
    if (Object.keys(state).length) parts[part.id] = state;
  }

  const inputs: Partial<Record<BoardPin, boolean>> = {};
  for (const part of project.parts) {
    const { board: bd, pins } = partDef(part.type);
    if (!bd) continue;
    for (const pin of pins) {
      const sim = bd.simPin(pin.name);
      if (!sim || board.outputs[sim] !== undefined) continue;
      const lvl = netLevels[at(direct, part, pin.name)] ?? "floating";
      if (lvl === "high") inputs[sim] = true;
      else if (lvl === "low") inputs[sim] = false;
      else {
        // Through a resistor: a pull-up/down sets the level when nothing drives the net directly.
        const id = at(conductive, part, pin.name);
        if (cSrc.low.has(id) && !cSrc.high.has(id)) inputs[sim] = false;
        else if (cSrc.high.has(id) && !cSrc.low.has(id)) inputs[sim] = true;
        else if (board.pullups?.includes(sim)) inputs[sim] = true;
      }
    }
  }
  return { parts, inputs, analog, netLevels };
}

function boardPinsOn(project: Project, net: Netlist, id: number): BoardPin[] {
  const pins: BoardPin[] = [];
  for (const part of project.parts) {
    const { board: bd, pins: defs } = partDef(part.type);
    if (!bd) continue;
    for (const pin of defs) {
      const sim = bd.simPin(pin.name);
      if (sim && net.netOf.get(pinKey({ part: part.id, pin: pin.name })) === id) pins.push(sim);
    }
  }
  return pins;
}
