import { LEG_CATCH } from "./breadboard";
import { partDef } from "./parts";
import type { PartDef, PinDef } from "./parts/types";
import type { Part, Project } from "./schema";

type Point = [number, number];

/** Where a pin sits on the canvas, after the part's rotation about its centre (as the canvas). */
export function pinPoint(part: Part, def: PartDef, pin: PinDef): Point {
  const dx = pin.x - def.width / 2;
  const dy = pin.y - def.height / 2;
  const rad = (part.rotation * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  return [
    part.x + def.width / 2 + dx * cos - dy * sin,
    part.y + def.height / 2 + dx * sin + dy * cos,
  ];
}

/**
 * Every part pin that sits in a breadboard hole, as [leg key, hole key] ("led1:A", "bb1:c12").
 * A leg plugs in when it is within LEG_CATCH of the hole on both axes. Breadboards and boards
 * do not plug into breadboards.
 */
export function pluggedPins(project: Project): [string, string][] {
  const boards = project.parts.filter((p) => partDef(p.type).strips);
  if (!boards.length) return [];
  const holes = new Map<string, string>();
  const cell = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`;
  for (const bb of boards) {
    const def = partDef(bb.type);
    for (const h of def.pins) holes.set(cell(...pinPoint(bb, def, h)), `${bb.id}:${h.name}`);
  }
  const out: [string, string][] = [];
  const reach = Math.floor(LEG_CATCH);
  for (const part of project.parts) {
    const def = partDef(part.type);
    if (def.strips || def.board) continue;
    for (const pin of def.pins) {
      const [x, y] = pinPoint(part, def, pin);
      search: for (let dx = -reach; dx <= reach; dx++)
        for (let dy = -reach; dy <= reach; dy++) {
          const hole = holes.get(cell(x + dx, y + dy));
          if (hole) {
            out.push([`${part.id}:${pin.name}`, hole]);
            break search;
          }
        }
    }
  }
  return out;
}
