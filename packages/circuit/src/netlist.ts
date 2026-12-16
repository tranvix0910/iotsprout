import { pluggedPins } from "./plugged";
import { partDef } from "./parts";
import type { Behavior } from "./parts/types";
import type { Part, PinRef, Project } from "./schema";

/** "partId:pinName" — one key per physical pin. */
export type PinKey = string;
export const pinKey = (p: PinRef): PinKey => `${p.part}:${p.pin}`;

export function parsePinKey(key: PinKey): PinRef {
  const i = key.indexOf(":");
  return { part: key.slice(0, i), pin: key.slice(i + 1) };
}

class UnionFind {
  private parent = new Map<string, string>();

  add(x: string): void {
    if (!this.parent.has(x)) this.parent.set(x, x);
  }

  find(x: string): string {
    this.add(x);
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root)!;
    for (let n = x; n !== root;) {
      const next = this.parent.get(n)!;
      this.parent.set(n, root);
      n = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

export interface Net {
  id: number;
  pins: PinKey[];
}

export interface Netlist {
  nets: Net[];
  /** Net id of each pin. Every pin of every part is present, connected or not. */
  netOf: Map<PinKey, number>;
}

/**
 * Merge pins into nets. Wires always join their ends. `joinBehavior` decides which part-internal
 * links count (e.g. only closed switches, or resistors only when they are treated as wires).
 */
export function buildNetlist(
  project: Project,
  joinBehavior: (part: Part, b: Behavior) => boolean = () => false,
): Netlist {
  const uf = new UnionFind();
  for (const part of project.parts) {
    const def = partDef(part.type);
    for (const pin of def.pins) uf.add(pinKey({ part: part.id, pin: pin.name }));
    // Pins tied together on the board itself (all GNDs, duplicate headers), and breadboard
    // holes joined by one clip.
    for (const [first, ...rest] of [...(def.board?.internal ?? []), ...(def.strips ?? [])])
      for (const other of rest) uf.union(`${part.id}:${first}`, `${part.id}:${other}`);
    for (const b of def.behaviors) {
      if (b.kind === "link" && joinBehavior(part, b))
        uf.union(`${part.id}:${b.a}`, `${part.id}:${b.b}`);
    }
  }
  for (const w of project.wires) uf.union(pinKey(w.from), pinKey(w.to));
  // A leg pushed into a breadboard hole joins that hole's strip.
  for (const [leg, hole] of pluggedPins(project)) uf.union(leg, hole);

  const byRoot = new Map<string, PinKey[]>();
  for (const part of project.parts) {
    for (const pin of partDef(part.type).pins) {
      const key = pinKey({ part: part.id, pin: pin.name });
      const root = uf.find(key);
      byRoot.set(root, [...(byRoot.get(root) ?? []), key]);
    }
  }
  const nets: Net[] = [];
  const netOf = new Map<PinKey, number>();
  for (const pins of byRoot.values()) {
    const id = nets.length;
    nets.push({ id, pins: pins.sort() });
    for (const p of pins) netOf.set(p, id);
  }
  return { nets, netOf };
}
