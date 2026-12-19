import { MECH_PARTS, type MechPart, type SnapPoint } from "./catalog";
import {
  combine,
  EMPTY_MASS,
  volume,
  geometryMass,
  place,
  transformMass,
  type MassProps,
  type PlacedPrimitive,
} from "./geometry";
import { add, between, fromEuler, qmul, rotate, scale, sub, type Quat, type Vec3 } from "./math";
import { robotSpec, type PartInstance, type RobotSpec, type RobotSpecInput } from "./spec";

/** A part instance with its catalog data and its resolved pose in the robot frame. */
export interface PlacedPart {
  instance: PartInstance;
  def: MechPart;
  body: string;
  /** Part origin in the robot frame at rest. */
  at: Vec3;
  rot: Quat;
}

/**
 * Resolves every part's pose. A part with a `mount` is moved so its snap point `snap` sits on
 * snap point `onto` of part `to` with the two normals facing each other; its own `rot` is
 * applied first, so it sets the twist about the normal. Mounts may chain and cross bodies;
 * a cycle is an error.
 */
export function placeParts(spec: RobotSpec): PlacedPart[] {
  const byId = new Map<string, { instance: PartInstance; body: string; bodyAt: Vec3 }>();
  for (const b of spec.bodies)
    for (const p of b.parts) byId.set(p.id, { instance: p, body: b.id, bodyAt: b.at });
  const done = new Map<string, PlacedPart>();
  const busy = new Set<string>();

  const snapOf = (def: MechPart, id: string): SnapPoint => {
    const s = def.snaps.find((x) => x.id === id);
    if (!s) throw new Error(`"${def.id}" has no snap point "${id}"`);
    return s;
  };

  const resolve = (id: string): PlacedPart => {
    const hit = done.get(id);
    if (hit) return hit;
    const entry = byId.get(id);
    if (!entry) throw new Error(`Unknown part "${id}"`);
    if (busy.has(id)) throw new Error(`Mount cycle through part "${id}"`);
    busy.add(id);
    const { instance, body, bodyAt } = entry;
    const def = MECH_PARTS[instance.part]!;
    const own = fromEuler(instance.rot);
    let at: Vec3, rot: Quat;
    const m = instance.mount;
    if (m) {
      const target = resolve(m.to);
      const onto = snapOf(target.def, m.onto);
      const mine = snapOf(def, m.snap);
      const goalNormal = scale(rotate(target.rot, onto.normal), -1);
      rot = qmul(between(rotate(own, mine.normal), goalNormal), own);
      const point = add(target.at, rotate(target.rot, onto.at));
      at = sub(point, rotate(rot, mine.at));
    } else {
      rot = own;
      at = add(bodyAt, instance.at);
    }
    busy.delete(id);
    const placed = { instance, def, body, at, rot };
    done.set(id, placed);
    return placed;
  };

  return [...byId.keys()].map(resolve);
}

/** Mass properties of one body in the robot frame. */
export function bodyMass(spec: RobotSpec, bodyId: string, placed = placeParts(spec)): MassProps {
  const body = spec.bodies.find((b) => b.id === bodyId);
  if (!body) throw new Error(`Unknown body "${bodyId}"`);
  const items = placed
    .filter((p) => p.body === bodyId)
    .map((p) => transformMass(geometryMass(p.def.geometry, p.def.mass), p.at, p.rot));
  for (const c of body.custom)
    items.push(transformMass(geometryMass([c], c.mass), body.at, [0, 0, 0, 1]));
  return items.length ? combine(items) : EMPTY_MASS;
}

/** Mass, centre of mass and inertia of the whole robot at rest, in the robot frame. */
export function robotMass(input: RobotSpecInput | RobotSpec): MassProps {
  const spec = robotSpec.parse(input);
  const placed = placeParts(spec);
  return combine(spec.bodies.map((b) => bodyMass(spec, b.id, placed)));
}

/**
 * Every primitive of a body, placed in the body's own frame (origin at `body.at`): what the
 * renderer draws for the body and what the world builds its colliders from.
 */
export function bodyPrimitives(
  spec: RobotSpec,
  bodyId: string,
  placed = placeParts(spec),
): PlacedPrimitive[] {
  const body = spec.bodies.find((b) => b.id === bodyId);
  if (!body) throw new Error(`Unknown body "${bodyId}"`);
  const out: PlacedPrimitive[] = [];
  for (const p of placed)
    if (p.body === bodyId)
      for (const g of p.def.geometry) out.push(place(g, sub(p.at, body.at), p.rot));
  for (const c of body.custom) out.push(place(c, [0, 0, 0], [0, 0, 0, 1]));
  return out;
}

/** The friction a part's colliders use: the part's, else its wheel's, else 0.8. */
export const partFriction = (def: MechPart) => def.friction ?? def.wheel?.friction ?? 0.8;

/**
 * Water the robot pushes away when fully submerged, m³: every primitive's volume × its
 * `displace` share. Fully under water it is lifted by ρ·g·V; it floats if its mass is less
 * than ρ·V (Archimedes), which is how a ROV is trimmed.
 */
export function robotDisplacement(input: RobotSpecInput | RobotSpec): number {
  const spec = robotSpec.parse(input);
  let v = 0;
  for (const p of placeParts(spec))
    for (const g of p.def.geometry) if (g.shape !== "torus") v += volume(g) * g.displace;
  for (const b of spec.bodies)
    for (const c of b.custom) if (c.shape !== "torus") v += volume(c) * c.displace;
  return v;
}
