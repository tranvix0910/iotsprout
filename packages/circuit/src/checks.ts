import { solveAnalog } from "./analog/project";
import { pinKey, parsePinKey } from "./netlist";
import { partDef } from "./parts";
import { conductiveNetlist, directNetlist, type BoardState } from "./resolve";
import type { Part, Project } from "./schema";

export type WarningCode = "led-no-resistor" | "short-circuit" | "no-ground" | "analog-error";

export interface CircuitWarning {
  code: WarningCode;
  /** Parts the learner should look at. */
  parts: string[];
  message: string;
}

const isDiodePart = (p: Part) => partDef(p.type).behaviors.some((b) => b.kind === "diode");
const groundPins = (p: Part) =>
  partDef(p.type)
    .pins.filter((x) => x.kind === "ground")
    .map((x) => x.name);

/**
 * Common beginner mistakes. Pure function of the circuit (and, for shorts, the pin outputs),
 * so the editor can show warnings while the learner is still wiring.
 */
export function checkCircuit(
  project: Project,
  board: BoardState = { outputs: {} },
): CircuitWarning[] {
  const warnings: CircuitWarning[] = [];
  const direct = directNetlist(project);
  const conductive = conductiveNetlist(project);
  const board_ = project.parts.find((p) => partDef(p.type).board);
  const boardDef = board_ && partDef(board_.type);

  const netKind = (netId: number) => {
    let high = false;
    let low = false;
    const drivers: string[] = [];
    for (const key of direct.nets[netId]?.pins ?? []) {
      const ref = parsePinKey(key);
      if (ref.part !== board_?.id) continue;
      const def = boardDef?.pins.find((p) => p.name === ref.pin);
      if (def?.kind === "ground") low = true;
      if (boardDef?.board?.supply(ref.pin)) high = true;
      const sim = boardDef?.board?.simPin(ref.pin);
      const out = sim ? board.outputs[sim] : undefined;
      if (out !== undefined) {
        if (out) high = true;
        else low = true;
        drivers.push(ref.pin);
      }
    }
    return { high, low, drivers };
  };

  // LED connected straight between a source and ground, with no resistor in the loop.
  for (const part of project.parts.filter(isDiodePart)) {
    for (const b of partDef(part.type).behaviors) {
      if (b.kind !== "diode") continue;
      const a = netKind(direct.netOf.get(pinKey({ part: part.id, pin: b.anode })) ?? -1);
      const c = netKind(direct.netOf.get(pinKey({ part: part.id, pin: b.cathode })) ?? -1);
      const anodeSource = a.high || a.drivers.length > 0;
      if (anodeSource && c.low) {
        warnings.push({
          code: "led-no-resistor",
          parts: [part.id],
          message: `${part.id} has no resistor. Add one (220 Ω is typical) between the pin and the LED, or it will burn out.`,
        });
        break;
      }
    }
  }

  // A net that is driven HIGH and tied to ground at the same time.
  for (const net of direct.nets) {
    const k = netKind(net.id);
    if (k.high && k.low) {
      const parts = [...new Set(net.pins.map((p) => parsePinKey(p).part))];
      warnings.push({
        code: "short-circuit",
        parts,
        message: `Short circuit: ${k.drivers.length ? `pin ${k.drivers.join(", ")} is` : "5V is"} connected straight to GND. This can damage the board.`,
      });
    }
  }

  // A part that needs ground but has no path to the board's GND.
  if (board_) {
    const gndNet = conductive.netOf.get(pinKey({ part: board_.id, pin: "GND.1" }));
    for (const part of project.parts) {
      if (part.id === board_.id) continue;
      const def = partDef(part.type);
      const needsGround =
        groundPins(part).length > 0 || def.behaviors.some((b) => b.kind === "diode");
      if (!needsGround) continue;
      const pins = groundPins(part).length
        ? groundPins(part)
        : def.behaviors.flatMap((b) => (b.kind === "diode" ? [b.cathode] : []));
      const anyWired = def.pins.some((p) =>
        project.wires.some(
          (w) =>
            pinKey(w.from) === pinKey({ part: part.id, pin: p.name }) ||
            pinKey(w.to) === pinKey({ part: part.id, pin: p.name }),
        ),
      );
      if (!anyWired) continue; // not wired at all yet; nothing to say
      const grounded = pins.some(
        (pin) => conductive.netOf.get(pinKey({ part: part.id, pin })) === gndNet,
      );
      if (!grounded) {
        warnings.push({
          code: "no-ground",
          parts: [part.id],
          message: `${part.id} is not connected to GND, so it cannot work.`,
        });
      }
    }
  }
  // Why the analog solver gave up: from the running circuit, or a DC solve when stopped.
  const error = board.analog ? board.analog.error : solveAnalog(project, board)?.error;
  if (error) {
    const named = /^([^:\s]+):/.exec(error)?.[1];
    const part = project.parts.find((p) => p.id === named);
    warnings.push({
      code: "analog-error",
      parts: part ? [part.id] : [],
      message: `The analog circuit could not be solved: ${error}`,
    });
  }
  return warnings;
}
