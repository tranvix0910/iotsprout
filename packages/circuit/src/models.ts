import { type Netlist, pinKey } from "./netlist";
import { partDef, unoSimPin, unoSupply } from "./parts";
import { conductiveNetlist, directNetlist } from "./resolve";
import type { Part, Project } from "./schema";

/** A part run by a sim-core device model, with each of its pins traced to the board. */
export interface ModelBinding {
  part: string;
  model: string;
  props: Part["props"];
  /** Board pin ("D2", "A0") a part pin reaches, "high"/"low" for a supply or GND, or absent. */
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
  const trace = (key: string) =>
    directBoard.get(direct.netOf.get(key) ?? -1) ??
    conductiveBoard.get(conductive.netOf.get(key) ?? -1);
  const out: ModelBinding[] = [];
  for (const part of project.parts) {
    const def = partDef(part.type);
    if (!def.model) continue;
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
    if (part.type !== "arduino-uno") continue;
    for (const pin of partDef(part.type).pins) {
      const id = net.netOf.get(pinKey({ part: part.id, pin: pin.name }));
      if (id === undefined) continue;
      const sim = unoSimPin(pin.name);
      const level = pin.kind === "ground" ? "low" : unoSupply(pin.name) ? "high" : undefined;
      const prev = found.get(id);
      if (sim && (!prev || prev === "high" || prev === "low")) found.set(id, sim);
      else if (level && !prev) found.set(id, level);
    }
  }
  return found;
}
