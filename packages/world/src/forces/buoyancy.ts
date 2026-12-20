import type { Primitive } from "@iotsprout/robot";

/*
 * Buoyancy and water drag (T15.23, T15.24).
 *
 * Buoyancy (Archimedes): a body in a fluid is pushed up by the weight of the fluid it pushes
 * away, F = ρ·g·V_submerged, acting at the centre of the submerged volume (the centre of
 * buoyancy). A hull's shape matters because the centre of buoyancy moves as it heels; that
 * movement is what rights a boat. So every primitive of a robot is cut into a grid of small
 * cells (`samplePoints`), each carrying its share of the primitive's volume × `displace`. A
 * cell is treated as a small cube of the cell's vertical extent, and pushes up with
 * ρ·g·v·f at its own centre, f its submerged fraction (`submergedFraction`). Summed over all
 * cells this gives the buoyant force and moment of any shape at any heel and trim.
 *
 * Drag: water drag on a part is linear + quadratic in its speed through the water, per axis
 * of the part's own frame (the form of Fossen, "Handbook of Marine Craft Hydrodynamics and
 * Motion Control", ch. 6, with diagonal damping):
 *
 *   F_i = −½·ρ·C_i·A_i·(|v_i| + u_c)·v_i
 *
 * A_i is the area of the part's bounding box face across axis i and C_i its drag coefficient
 * (`hullDrag`, default 1, a bluff body; Hoerner, "Fluid-Dynamic Drag"). The linear term u_c
 * (LINEAR_SPEED, 3 cm/s) stands for skin friction and wave making, which dominate at creeping
 * speeds; above a few cm/s the quadratic term takes over. Rotation is damped the same way: a
 * plate of length L and height h turning at ω about its middle feels a torque of
 * ρ·C·h·L⁴·ω|ω|/64 (the drag integrated along the plate), from each face.
 *
 * Known limits: no added mass (a real hull also drags water along when it accelerates, which
 * makes it feel 10–100% heavier); no waves, so no wave-making resistance or pitching in a
 * swell; a cell's submerged share ignores its tilt (fine for cells of a few cm); drag acts at
 * each part's centre with the part's submerged share, so a half-submerged part's drag acts a
 * little too high; the water's free surface is flat and still apart from the current.
 */

/** Fresh water at 25 °C, kg/m³. */
export const WATER_DENSITY = 997;
/** Air at sea level and 15 °C, kg/m³. */
export const AIR_DENSITY = 1.225;
/** Speed below which drag is mainly linear, m/s. */
export const LINEAR_SPEED = 0.03;
/** Target cell size for buoyancy samples, m. */
export const CELL = 0.03;
/** Most cells along one axis of a primitive. */
const MAX_CELLS = 6;

type Vec3 = [number, number, number];

/** Whether a point in the primitive's own frame is inside it. */
export function insidePrimitive(p: Primitive, [x, y, z]: Vec3): boolean {
  switch (p.shape) {
    case "box":
      return (
        Math.abs(x) <= p.size[0] / 2 && Math.abs(y) <= p.size[1] / 2 && Math.abs(z) <= p.size[2] / 2
      );
    case "cylinder":
      return Math.abs(y) <= p.height / 2 && x * x + z * z <= p.radius ** 2;
    case "cone": {
      // Base at y = −h/2, apex at +h/2.
      const r = p.radius * (0.5 - y / p.height);
      return Math.abs(y) <= p.height / 2 && x * x + z * z <= r * r;
    }
    case "sphere":
      return x * x + y * y + z * z <= p.radius ** 2;
    case "capsule": {
      const dy = Math.max(0, Math.abs(y) - p.height / 2);
      return x * x + dy * dy + z * z <= p.radius ** 2;
    }
    case "torus":
      return false;
    case "extrude": {
      if (Math.abs(y) > p.height / 2) return false;
      let sign = 0;
      const pts = p.points;
      for (let i = 0; i < pts.length; i++) {
        const [ax, az] = pts[i]!;
        const [bx, bz] = pts[(i + 1) % pts.length]!;
        const c = (bx - ax) * (z - az) - (bz - az) * (x - ax);
        if (Math.abs(c) < 1e-15) continue;
        if (sign === 0) sign = Math.sign(c);
        else if (Math.sign(c) !== sign) return false;
      }
      return true;
    }
  }
}

/** Half sizes of a primitive's own bounding box (before its rotation), m. */
export function localHalfSize(p: Primitive): Vec3 {
  switch (p.shape) {
    case "box":
      return [p.size[0] / 2, p.size[1] / 2, p.size[2] / 2];
    case "cylinder":
    case "cone":
      return [p.radius, p.height / 2, p.radius];
    case "sphere":
      return [p.radius, p.radius, p.radius];
    case "capsule":
      return [p.radius, p.height / 2 + p.radius, p.radius];
    case "torus":
      return [p.radius + p.tube, p.tube, p.radius + p.tube];
    case "extrude": {
      let mx = 0,
        mz = 0;
      for (const [x, z] of p.points)
        [mx, mz] = [Math.max(mx, Math.abs(x)), Math.max(mz, Math.abs(z))];
      return [mx, p.height / 2, mz];
    }
  }
}

/**
 * Buoyancy cells of a primitive in its own frame: the centres of the grid cells inside the
 * shape and the cell size. Every cell carries the same share of the volume. A shape too thin
 * for any cell centre to fall inside gets one cell at its centre.
 */
export function samplePoints(p: Primitive): { points: Vec3[]; cell: Vec3 } {
  const h = localHalfSize(p);
  const n = h.map((v) => Math.min(MAX_CELLS, Math.max(1, Math.round((2 * v) / CELL)))) as Vec3;
  const cell = h.map((v, i) => (2 * v) / n[i]!) as Vec3;
  const points: Vec3[] = [];
  for (let i = 0; i < n[0]; i++)
    for (let j = 0; j < n[1]; j++)
      for (let k = 0; k < n[2]; k++) {
        const pt: Vec3 = [
          -h[0] + (i + 0.5) * cell[0],
          -h[1] + (j + 0.5) * cell[1],
          -h[2] + (k + 0.5) * cell[2],
        ];
        if (insidePrimitive(p, pt)) points.push(pt);
      }
  if (!points.length) points.push([0, 0, 0]);
  return { points, cell };
}

/**
 * Share of a cell that is under water: its centre is `depth` m below the surface (negative
 * above it) and it reaches `halfHeight` m above and below its centre.
 */
export function submergedFraction(depth: number, halfHeight: number): number {
  if (halfHeight <= 0) return depth > 0 ? 1 : 0;
  return Math.min(1, Math.max(0, (depth + halfHeight) / (2 * halfHeight)));
}

/** Buoyant force of `volume` m³ with `fraction` of it submerged, N (up). */
export const buoyancy = (volume: number, fraction: number, rho = WATER_DENSITY, g = 9.81) =>
  rho * g * volume * fraction;

/** Linear + quadratic drag along one axis: speed v (m/s), face area (m²) and coefficient. */
export function dragForce(v: number, area: number, cd: number, rho = WATER_DENSITY): number {
  return -0.5 * rho * cd * area * (Math.abs(v) + LINEAR_SPEED) * v;
}

/**
 * Torque damping a box of half sizes `half` (m) turning at `w` rad/s about one of its axes:
 * `a` and `b` are the half sizes across that axis, `c` the one along it. Both faces that sweep
 * through the water add ρ·C·h·L⁴·ω|ω|/64 (plus the linear part), N·m.
 */
export function rotationDrag(
  w: number,
  a: number,
  b: number,
  c: number,
  cd: number,
  rho = WATER_DENSITY,
): number {
  const plate = (len: number, h: number) => (rho * cd * h * len ** 4) / 64;
  const k = plate(2 * a, 2 * c) + plate(2 * b, 2 * c);
  // The linear part at the plate's tip speed scale.
  const tip = Math.max(a, b);
  return -k * (Math.abs(w) + LINEAR_SPEED / Math.max(tip, 1e-3)) * w;
}
