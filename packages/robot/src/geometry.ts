import { z } from "zod";
import {
  IDENTITY_Q,
  ZERO_M,
  add,
  diag,
  fromEuler,
  madd,
  principalAxes,
  qmul,
  rotate,
  rotateInertia,
  scale,
  steiner,
  sub,
  type Mat3,
  type Quat,
  type Vec3,
} from "./math";

/*
 * The procedural shape of a mechanical part: a list of primitives in the part's own frame. The
 * same list builds the three.js meshes (renderer) and the Rapier colliders (physics), and gives
 * the part's centre of mass and inertia, so what the learner sees is what the physics uses.
 *
 * Axis conventions match three.js and Rapier, so neither side has to convert:
 * - cylinder, cone and capsule run along local +y and are centred on their mid-height;
 * - torus lies in the local x-z plane (its axis is +y);
 * - extrude is a convex polygon of [x, z] points in the x-z plane, extruded along y by `height`
 *   and centred on y = 0 (three.js: ExtrudeGeometry then rotate; Rapier: convex hull).
 * Lengths are metres, rotations Euler degrees in three.js's default XYZ order.
 */

const finite = z.number().finite();
const len = finite.positive().max(20);
export const vec3 = z.tuple([finite, finite, finite]);
const color = z.string().regex(/^#[0-9a-f]{6}$/i, "Colours are #rrggbb");

const common = {
  /** Centre of the primitive in the part frame. */
  at: vec3.default([0, 0, 0]),
  /** Rotation in the part frame, Euler degrees (XYZ order). */
  rot: vec3.default([0, 0, 0]),
  color: color.default("#888888"),
  /** Builds a collider. False for visual-only detail (labels, thin tyre treads, a torus). */
  collide: z.boolean().default(true),
  /**
   * Relative density: the part's mass is shared over its primitives by volume × weight. 0 makes
   * a primitive massless (an air-filled envelope, a decal).
   */
  weight: finite.min(0).max(1000).default(1),
  /**
   * Share of the primitive's volume that pushes water away when submerged (the world's
   * buoyancy model): 1 for a sealed hull or a solid, less for a flooded frame or a thruster
   * whose motor is open to the water, 0 for parts that do not count.
   */
  displace: finite.min(0).max(1).default(1),
};

export const primitive = z.discriminatedUnion("shape", [
  z.object({ shape: z.literal("box"), size: z.tuple([len, len, len]), ...common }),
  z.object({ shape: z.literal("cylinder"), radius: len, height: len, ...common }),
  z.object({ shape: z.literal("cone"), radius: len, height: len, ...common }),
  z.object({ shape: z.literal("sphere"), radius: len, ...common }),
  /** `height` is the straight middle part; the whole capsule is height + 2·radius long. */
  z.object({ shape: z.literal("capsule"), radius: len, height: len, ...common }),
  /** Visual only: Rapier has no torus shape, so a torus never collides and carries no mass. */
  z.object({
    shape: z.literal("torus"),
    radius: len,
    tube: len,
    ...common,
    collide: z.literal(false).default(false),
    weight: z.literal(0).default(0),
  }),
  z.object({
    shape: z.literal("extrude"),
    points: z
      .array(z.tuple([finite, finite]))
      .min(3)
      .max(32),
    height: len,
    ...common,
  }),
]);
export type Primitive = z.output<typeof primitive>;
export type PrimitiveInput = z.input<typeof primitive>;

/** Mass properties of a body: mass, centre of mass and inertia tensor about the centre of mass. */
export interface MassProps {
  mass: number;
  com: Vec3;
  /** Row-major inertia tensor about `com`, in the frame of the owner, kg·m². */
  inertia: Mat3;
}

export const EMPTY_MASS: MassProps = { mass: 0, com: [0, 0, 0], inertia: ZERO_M };

/** Signed area of a polygon; positive when the points run counter-clockwise. */
function polyArea(p: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i]!;
    const [x1, y1] = p[(i + 1) % p.length]!;
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

/** True when every turn goes the same way (a convex polygon, as Rapier's convex hull needs). */
export function isConvex(p: [number, number][]): boolean {
  let sign = 0;
  for (let i = 0; i < p.length; i++) {
    const [ax, ay] = p[i]!;
    const [bx, by] = p[(i + 1) % p.length]!;
    const [cx, cy] = p[(i + 2) % p.length]!;
    const c = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(c) < 1e-12) continue;
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) return false;
  }
  return sign !== 0;
}

/** Volume of a primitive, m³. */
export function volume(p: Primitive): number {
  switch (p.shape) {
    case "box":
      return p.size[0] * p.size[1] * p.size[2];
    case "cylinder":
      return Math.PI * p.radius ** 2 * p.height;
    case "cone":
      return (Math.PI * p.radius ** 2 * p.height) / 3;
    case "sphere":
      return (4 / 3) * Math.PI * p.radius ** 3;
    case "capsule":
      return Math.PI * p.radius ** 2 * p.height + (4 / 3) * Math.PI * p.radius ** 3;
    case "torus":
      return 2 * Math.PI ** 2 * p.radius * p.tube ** 2;
    case "extrude":
      return Math.abs(polyArea(p.points)) * p.height;
  }
}

/**
 * A solid primitive of mass m: centre of mass offset (in the primitive's own frame) and principal
 * inertia about it. Formulas from any statics/dynamics text (e.g. Meriam & Kraige, "Engineering
 * Mechanics: Dynamics", appendix B, table of mass moments of inertia).
 */
function solid(p: Primitive, m: number): { com: Vec3; inertia: Mat3 } {
  const s = principal(p, m);
  return { com: s.com, inertia: rotateInertia(s.frame, diag(s.principal)) };
}

/**
 * Mass properties of one primitive of mass m in its own frame, as Rapier's
 * `ColliderDesc.setMassProperties` wants them: centre of mass, principal moments and the
 * rotation of the principal axes.
 */
export function principal(p: Primitive, m: number): { com: Vec3; principal: Vec3; frame: Quat } {
  const t = tensor(p, m);
  if (p.shape !== "extrude")
    return { com: t.com, principal: [t.inertia[0], t.inertia[4], t.inertia[8]], frame: IDENTITY_Q };
  // An extrusion has a product of inertia I_xz unless it is symmetric.
  const { values, frame } = principalAxes(t.inertia);
  return { com: t.com, principal: values, frame };
}

function tensor(p: Primitive, m: number): { com: Vec3; inertia: Mat3 } {
  switch (p.shape) {
    case "box": {
      const [a, b, c] = p.size;
      return {
        com: [0, 0, 0],
        inertia: diag([
          (m * (b * b + c * c)) / 12,
          (m * (a * a + c * c)) / 12,
          (m * (a * a + b * b)) / 12,
        ]),
      };
    }
    case "cylinder": {
      const r = p.radius,
        h = p.height;
      const side = (m * (3 * r * r + h * h)) / 12;
      return { com: [0, 0, 0], inertia: diag([side, (m * r * r) / 2, side]) };
    }
    case "cone": {
      // A cone centred on its mid-height: the centre of mass sits h/4 above the base, i.e. h/4
      // below the middle. Inertia about that point: axial 3mr²/10, transverse 3m(r²/20 + h²/80).
      const r = p.radius,
        h = p.height;
      const side = 3 * m * ((r * r) / 20 + (h * h) / 80);
      return { com: [0, -h / 4, 0], inertia: diag([side, (3 * m * r * r) / 10, side]) };
    }
    case "sphere": {
      const i = (2 / 5) * m * p.radius ** 2;
      return { com: [0, 0, 0], inertia: diag([i, i, i]) };
    }
    case "capsule": {
      // A cylinder plus two hemispheres, by volume share; hemisphere terms from the parallel-axis
      // theorem (hemisphere CoM 3r/8 from its flat face).
      const r = p.radius,
        h = p.height;
      const vc = Math.PI * r * r * h,
        vs = (4 / 3) * Math.PI * r ** 3;
      const mc = (m * vc) / (vc + vs),
        ms = m - mc;
      const axial = (mc * r * r) / 2 + (2 / 5) * ms * r * r;
      const d = h / 2 + (3 * r) / 8;
      const hemiSide = (83 / 320) * ms * r * r + ms * d * d;
      const side = (mc * (3 * r * r + h * h)) / 12 + hemiSide;
      return { com: [0, 0, 0], inertia: diag([side, axial, side]) };
    }
    case "torus": {
      const R = p.radius,
        a = p.tube;
      const side = m * ((R * R) / 2 + (5 * a * a) / 8);
      return { com: [0, 0, 0], inertia: diag([side, m * (R * R + (3 * a * a) / 4), side]) };
    }
    case "extrude": {
      // Polygon area moments by Green's theorem (shoelace forms), in the x-z plane.
      const pts = p.points;
      let a2 = 0,
        cx = 0,
        cz = 0,
        ixx = 0,
        izz = 0,
        ixz = 0;
      for (let i = 0; i < pts.length; i++) {
        const [x0, z0] = pts[i]!;
        const [x1, z1] = pts[(i + 1) % pts.length]!;
        const c = x0 * z1 - x1 * z0;
        a2 += c;
        cx += (x0 + x1) * c;
        cz += (z0 + z1) * c;
        ixx += (x0 * x0 + x0 * x1 + x1 * x1) * c;
        izz += (z0 * z0 + z0 * z1 + z1 * z1) * c;
        ixz += (x0 * z1 + 2 * x0 * z0 + 2 * x1 * z1 + x1 * z0) * c;
      }
      const area = a2 / 2;
      cx /= 6 * area;
      cz /= 6 * area;
      // ∫x² dA, ∫z² dA, ∫xz dA about the origin, then about the centroid.
      const sxx = ixx / 12 - area * cx * cx;
      const szz = izz / 12 - area * cz * cz;
      const sxz = ixz / 24 - area * cx * cz;
      const k = m / area;
      const h2 = (m * p.height * p.height) / 12;
      return {
        com: [cx, 0, cz],
        // Products of inertia enter the tensor with a minus sign: I_xz = −∫xz dm.
        inertia: [k * szz + h2, 0, -k * sxz, 0, k * (sxx + szz), 0, -k * sxz, 0, k * sxx + h2],
      };
    }
  }
}

export const primitiveRotation = (p: Primitive): Quat => fromEuler(p.rot);

/** Combines mass properties given in one frame: total mass, combined CoM, inertia about it. */
export function combine(items: MassProps[]): MassProps {
  const mass = items.reduce((s, i) => s + i.mass, 0);
  if (mass <= 0) return EMPTY_MASS;
  const com = scale(
    items.reduce<Vec3>((s, i) => add(s, scale(i.com, i.mass)), [0, 0, 0]),
    1 / mass,
  );
  let inertia = ZERO_M;
  for (const i of items) inertia = madd(madd(inertia, i.inertia), steiner(i.mass, sub(i.com, com)));
  return { mass, com, inertia };
}

/** Moves mass properties into an outer frame where the owner sits at `at` with rotation `q`. */
export function transformMass(mp: MassProps, at: Vec3, q: Quat): MassProps {
  return { mass: mp.mass, com: add(at, rotate(q, mp.com)), inertia: rotateInertia(q, mp.inertia) };
}

/** Each primitive's share of `mass`, by volume × weight (all 0 when nothing has weight). */
export function massShares(prims: Primitive[], mass: number): number[] {
  const w = prims.map((p) => volume(p) * p.weight);
  const total = w.reduce((s, v) => s + v, 0);
  return w.map((v) => (total > 0 && mass > 0 ? (mass * v) / total : 0));
}

/**
 * Mass properties of a part of total `mass` built from `prims`, in the part frame. The mass is
 * shared by volume × weight, so overlapping primitives count twice (keep them apart, or give the
 * overlap weight 0).
 */
export function geometryMass(prims: Primitive[], mass: number): MassProps {
  const shares = massShares(prims, mass);
  if (shares.every((m) => m === 0)) return EMPTY_MASS;
  return combine(
    prims.map((p, i) => {
      const m = shares[i]!;
      const s = solid(p, m);
      const q = primitiveRotation(p);
      return transformMass({ mass: m, com: s.com, inertia: s.inertia }, p.at, q);
    }),
  );
}

/**
 * Axis-aligned bounds of a primitive, from sample points on its surface. By default in the part
 * frame; pass `at` and `q` for the primitive's pose in another frame (see `place`).
 */
export function primitiveBounds(
  p: Primitive,
  at: Vec3 = p.at,
  q: Quat = primitiveRotation(p),
): { min: Vec3; max: Vec3 } {
  const pts: Vec3[] = [];
  const ring = (r: number, y: number) => {
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * 2 * Math.PI;
      pts.push([r * Math.cos(a), y, r * Math.sin(a)]);
    }
  };
  switch (p.shape) {
    case "box": {
      const [a, b, c] = scale(p.size, 0.5);
      for (const sx of [-a, a])
        for (const sy of [-b, b]) for (const sz of [-c, c]) pts.push([sx, sy, sz]);
      break;
    }
    case "cylinder":
      ring(p.radius, -p.height / 2);
      ring(p.radius, p.height / 2);
      break;
    case "cone":
      ring(p.radius, -p.height / 2);
      pts.push([0, p.height / 2, 0]);
      break;
    case "sphere":
    case "capsule": {
      const h = p.shape === "capsule" ? p.height / 2 : 0;
      for (let i = 0; i <= 8; i++) {
        const t = (i / 8) * Math.PI - Math.PI / 2;
        ring(p.radius * Math.cos(t), p.radius * Math.sin(t) + (t > 0 ? h : -h));
      }
      break;
    }
    case "torus":
      ring(p.radius + p.tube, 0);
      ring(p.radius, p.tube);
      ring(p.radius, -p.tube);
      break;
    case "extrude":
      for (const [x, zz] of p.points) pts.push([x, -p.height / 2, zz], [x, p.height / 2, zz]);
      break;
  }
  const min: Vec3 = [Infinity, Infinity, Infinity],
    max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const v of pts) {
    const w = add(at, rotate(q, v));
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i]!, w[i]!);
      max[i] = Math.max(max[i]!, w[i]!);
    }
  }
  return { min, max };
}

export function bounds(prims: Primitive[]): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity],
    max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of prims) {
    const b = primitiveBounds(p);
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i]!, b.min[i]!);
      max[i] = Math.max(max[i]!, b.max[i]!);
    }
  }
  return { min, max };
}

/** A primitive moved into an outer frame (where its part sits at `at` with rotation `q`). */
export interface PlacedPrimitive {
  prim: Primitive;
  /** Centre in the outer frame. */
  at: Vec3;
  /** Rotation in the outer frame. */
  rot: Quat;
}

export function place(p: Primitive, at: Vec3, q: Quat): PlacedPrimitive {
  return { prim: p, at: add(at, rotate(q, p.at)), rot: qmul(q, primitiveRotation(p)) };
}
