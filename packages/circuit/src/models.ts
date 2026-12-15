import { pinKey } from "./netlist";
import { partDef, unoSimPin, unoSupply } from "./parts";
import { directNetlist } from "./resolve";
import type { Part, Project } from "./schema";

/** A part run by a sim-core device model, with each of its pins traced to the board. */
export interface ModelBinding {
  part: string;
  model: string;
  props: Part["props"];
  /** Board pin ("D2", "A0") a part pin is wired to, "high"/"low" for a supply or GND, or absent. */
  pins: Record<string, string | undefined>;
}

/**
 * Every part whose definition names a `model`, with its pins traced to the board through wires
 * and closed switches. The simulator passes each binding to sim-core's attachModel.
 */
export function modelBindings(project: Project): ModelBinding[] {
  const net = directNetlist(project);
  const board = new Map<number, string>();
  for (const part of project.parts) {
    if (part.type !== "arduino-uno") continue;
    for (const pin of partDef(part.type).pins) {
      const id = net.netOf.get(pinKey({ part: part.id, pin: pin.name }));
      if (id === undefined) continue;
      const sim = unoSimPin(pin.name);
      const level = pin.kind === "ground" ? "low" : unoSupply(pin.name) ? "high" : undefined;
      if (sim) board.set(id, sim);
      else if (level && !board.has(id)) board.set(id, level);
    }
  }
  const out: ModelBinding[] = [];
  for (const part of project.parts) {
    const def = partDef(part.type);
    if (!def.model) continue;
    const pins: ModelBinding["pins"] = {};
    for (const pin of def.pins)
      pins[pin.name] = board.get(net.netOf.get(pinKey({ part: part.id, pin: pin.name })) ?? -1);
    out.push({ part: part.id, model: def.model, props: { ...def.defaults, ...part.props }, pins });
  }
  return out;
}
