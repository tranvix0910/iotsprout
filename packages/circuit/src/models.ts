import { directNetlist, resolve, type BoardPin, type BoardState, type PartState } from "./resolve";
import { pinKey } from "./netlist";
import { partDef, unoSimPin } from "./parts";
import type { Part, Project } from "./schema";

/** A part that sim-core runs with a device model, with the board pin behind each of its pins. */
export interface ModelBinding {
  part: Part;
  model: string;
  /** Board pin wired (directly or through closed switches) to each part pin, by pin name. */
  pins: Record<string, BoardPin | undefined>;
  /** The part's props over its definition's defaults. */
  props: Part["props"];
}

/**
 * Every part in the project whose definition names a device model. The simulator glue looks
 * each `model` up in sim-core's DEVICE_MODELS and passes it `pins` and `props`.
 */
export function modelBindings(project: Project): ModelBinding[] {
  const net = directNetlist(project);
  const boardPinOnNet = new Map<number, BoardPin>();
  for (const part of project.parts) {
    if (part.type !== "arduino-uno") continue;
    for (const pin of partDef(part.type).pins) {
      const sim = unoSimPin(pin.name);
      const id = net.netOf.get(pinKey({ part: part.id, pin: pin.name }));
      if (sim && id !== undefined && !boardPinOnNet.has(id)) boardPinOnNet.set(id, sim);
    }
  }
  const out: ModelBinding[] = [];
  for (const part of project.parts) {
    const def = partDef(part.type);
    if (!def.model) continue;
    const pins: ModelBinding["pins"] = {};
    for (const pin of def.pins) {
      const id = net.netOf.get(pinKey({ part: part.id, pin: pin.name }));
      pins[pin.name] = id === undefined ? undefined : boardPinOnNet.get(id);
    }
    out.push({ part, model: def.model, pins, props: { ...def.defaults, ...part.props } });
  }
  return out;
}

/**
 * Models that live in the circuit itself because their output is a change of the circuit (a
 * relay's coil moves its contacts). Each maps the part's resolved state to the props it sets.
 */
export const CIRCUIT_MODELS: Record<string, (state: PartState | undefined) => Part["props"]> = {
  relay: (state) => ({ energized: state?.active === true }),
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
