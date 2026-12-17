import { type Netlist, pinKey } from "./netlist";
import { partDef } from "./parts";
import {
  type BoardState,
  type PartState,
  conductiveNetlist,
  directNetlist,
  resolve,
} from "./resolve";
import type { Part, Project } from "./schema";

/** A part run by a sim-core device model, with each of its pins traced to the board. */
export interface ModelBinding {
  part: string;
  model: string;
  props: Part["props"];
  /**
   * Board pin ("D2", "A0") a part pin reaches, "high"/"low" for a supply or GND, another model
   * part's output ("hb1:OUT1", see PartDef.outputs), or absent.
   */
  pins: Record<string, string | undefined>;
}

/**
 * Every part whose definition names a `model`, with its pins traced to the board through wires
 * and closed switches, or failing that through resistors. The simulator passes each binding to
 * sim-core's attachModel.
 */
export function modelBindings(project: Project): ModelBinding[] {
  // Wires first, so a pull-up resistor does not join a supply to the pin it pulls; then through
  // resistors, so series resistors on LED segments still carry the board pin.
  const direct = directNetlist(project);
  const conductive = conductiveNetlist(project);
  const directBoard = boardNets(project, direct);
  const conductiveBoard = boardNets(project, conductive);
  // Driver outputs (an L298N's OUT1) by net, for the parts they drive (a DC motor).
  const driven = new Map<number, string>();
  for (const part of project.parts)
    for (const pin of partDef(part.type).outputs ?? []) {
      const id = direct.netOf.get(pinKey({ part: part.id, pin }));
      if (id !== undefined && !driven.has(id)) driven.set(id, `${part.id}:${pin}`);
    }
  const trace = (key: string) => {
    const out = driven.get(direct.netOf.get(key) ?? -1);
    return (
      directBoard.get(direct.netOf.get(key) ?? -1) ??
      conductiveBoard.get(conductive.netOf.get(key) ?? -1) ??
      (out === key ? undefined : out) // a driver's own output is not an input to it
    );
  };
  const out: ModelBinding[] = [];
  for (const part of project.parts) {
    const def = partDef(part.type);
    if (!def.model || def.board) continue;
    const pins: ModelBinding["pins"] = {};
    for (const pin of def.pins) pins[pin.name] = trace(pinKey({ part: part.id, pin: pin.name }));
    out.push({ part: part.id, model: def.model, props: { ...def.defaults, ...part.props }, pins });
  }
  return out;
}

/** What each net reaches on the board: an I/O pin (preferred), else "high"/"low" for a supply/GND. */
function boardNets(project: Project, net: Netlist): Map<number, string> {
  const found = new Map<number, string>();
  for (const part of project.parts) {
    const { board: bd, pins } = partDef(part.type);
    if (!bd) continue;
    for (const pin of pins) {
      const id = net.netOf.get(pinKey({ part: part.id, pin: pin.name }));
      if (id === undefined) continue;
      const sim = bd.simPin(pin.name);
      const level = pin.kind === "ground" ? "low" : bd.supply(pin.name) ? "high" : undefined;
      const prev = found.get(id);
      if (sim && (!prev || prev === "high" || prev === "low")) found.set(id, sim);
      else if (level && !prev) found.set(id, level);
    }
  }
  return found;
}

/**
 * Models that live in the circuit itself because their output is a change of the circuit (a
 * relay's coil moves its contacts). Each maps the part's resolved state to the props it sets.
 */
export const CIRCUIT_MODELS: Record<string, (state: PartState | undefined) => Part["props"]> = {
  relay: (state) => ({ energized: state?.active === true }),
  // Relay modules: which optocoupler inputs conduct; `trigger` picks the one that counts.
  "relay-module": (state) => {
    const ch = state?.channels ?? {};
    return { low1: !!ch.low1, high1: !!ch.high1, low2: !!ch.low2, high2: !!ch.high2 };
  },
};

/**
 * resolve(), then feed circuit models back (relay coil → contacts) until nothing changes, so a
 * relay can switch a circuit that drives another relay. Returns the settled project and result.
 */
export function resolveWithModels(project: Project, board: BoardState, maxPasses = 8) {
  let current = project;
  let res = resolve(current, board);
  for (let pass = 0; pass < maxPasses; pass++) {
    let changed = false;
    const parts = current.parts.map((part) => {
      const model = partDef(part.type).model;
      const feedback = model && CIRCUIT_MODELS[model];
      if (!feedback) return part;
      const props = feedback(res.parts[part.id]);
      if (Object.entries(props).every(([k, v]) => part.props[k] === v)) return part;
      changed = true;
      return { ...part, props: { ...part.props, ...props } };
    });
    if (!changed) break;
    current = { ...current, parts };
    res = resolve(current, board);
  }
  return { project: current, resolution: res };
}
