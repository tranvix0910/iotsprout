import type { SuctionSpec } from "@iotsprout/robot";
import { rotate, type V3 } from "../math";
import { RAPIER } from "../rapier";
import { STEP_S, type World, type WorldPlugin } from "../world";

/**
 * Fan suction (X1 wall climber). A ducted fan pulls air out of the space between a foam skirt
 * and the surface it faces, so the pressure inside drops by Δp below the room's, and the room
 * pushes the robot onto the surface with
 *
 *   F = Δp · A · max(0, 1 − gap / leakGap)
 *
 * A is the skirt's seal area. A fan's static pressure grows with the square of its speed (the fan
 * laws, e.g. White, "Fluid Mechanics", ch. 11), and its speed follows the ESC throttle u, so the
 * pressure it can hold is u² · Δp_max. The fan and the air in the skirt take time to get there:
 * a first-order lag with time constant τ, solved exactly for each 1 ms step. Air leaks in under
 * the skirt's edge: the wider the gap between the seal and the surface, the less pressure the
 * fan keeps, down to none at `leakGap`. The gap is the distance along the skirt's outward normal
 * from its seal to the first surface that is not part of the robot.
 *
 * The force acts at the seal's centre, along the skirt's normal toward the surface. Whether the
 * robot stays on the wall is then up to Rapier's contact friction at its wheels: they hold the
 * robot while μ·N exceeds its weight, and it slides down when the suction is too weak.
 *
 * Known limits: the pressure is uniform under the skirt and the leakage is linear in the gap
 * (real skirts seal unevenly and leak more on rough surfaces); the fan's thrust out of the
 * exhaust (which also pushes the robot onto the wall) and its torque are ignored; the skirt
 * itself does not collide, so it never wears or catches on edges; the surface must be flat
 * under the skirt (one ray from its centre sees it).
 */

export interface SuctionState {
  /** Pressure drop under the skirt, Pa. */
  pressure: number;
  /** Seal-to-surface gap at the last step, m (Infinity with no surface in range). */
  gap: number;
  /** Suction force at the last step, N. */
  force: number;
}

/** Pressure drop the fan holds at throttle `u` (0–1) with no leakage, Pa: Δp ∝ speed². */
export function fanPressure(maxPressure: number, throttle: number): number {
  const u = Math.min(1, Math.max(0, throttle));
  return u * u * maxPressure;
}

/** Pressure after `dt` s toward `target` with time constant `tau` (exact first-order step). */
export function pressureStep(p: number, target: number, tau: number, dt: number): number {
  return p + (target - p) * (1 - Math.exp(-dt / tau));
}

/** Suction force, N, from the pressure drop, seal area and gap. */
export function suctionForce(pressure: number, area: number, gap: number, leakGap: number) {
  return pressure * area * Math.max(0, 1 - Math.max(0, gap) / leakGap);
}

export function suctionPlugin(
  specs: SuctionSpec[],
  states: Map<string, SuctionState> = new Map(),
): WorldPlugin {
  const cups: {
    spec: SuctionSpec;
    params: { area: number; maxPressure: number; tau: number; leakGap: number };
    seal: V3;
    normal: V3;
    state: SuctionState;
  }[] = [];
  return {
    name: "suction",
    setup(w) {
      for (const spec of specs) {
        const pose = w.partPoses.get(spec.part)!;
        const def = pose.part.def;
        const snap = def.snaps.find((s) => s.id === "seal");
        const at = snap ? { x: snap.at[0], y: snap.at[1], z: snap.at[2] } : { x: 0, y: 0, z: 0 };
        const n = snap ? { x: snap.normal[0], y: snap.normal[1], z: snap.normal[2] } : null;
        const seal = rotate(pose.rot, at);
        const state = { pressure: 0, gap: Infinity, force: 0 };
        states.set(spec.part, state);
        cups.push({
          spec,
          params: def.suction!,
          seal: { x: pose.at.x + seal.x, y: pose.at.y + seal.y, z: pose.at.z + seal.z },
          normal: rotate(pose.rot, n ?? { x: 0, y: -1, z: 0 }),
          state,
        });
      }
    },
    beforeStep(w) {
      const own = new Set(w.robotBodies.map((b) => b.handle));
      for (const c of cups) {
        const body = w.partPoses.get(c.spec.part)!.body;
        const q = body.rotation();
        const t = body.translation();
        const r = rotate(q, c.seal);
        const at = { x: t.x + r.x, y: t.y + r.y, z: t.z + r.z };
        const dir = rotate(q, c.normal);
        const p = c.params;
        c.state.pressure = pressureStep(
          c.state.pressure,
          fanPressure(p.maxPressure, w.input(c.spec.input)),
          p.tau,
          STEP_S,
        );
        const gap = gapTo(w, own, at, dir, p.leakGap * 4);
        c.state.gap = gap;
        const f = Number.isFinite(gap) ? suctionForce(c.state.pressure, p.area, gap, p.leakGap) : 0;
        c.state.force = f;
        if (f <= 0) continue;
        const j = f * STEP_S;
        body.applyImpulseAtPoint({ x: dir.x * j, y: dir.y * j, z: dir.z * j }, at, true);
        w.forces.set(`suction:${c.spec.part}`, {
          at,
          force: { x: dir.x * f, y: dir.y * f, z: dir.z * f },
        });
      }
    },
  };
}

/** Distance along `dir` from `at` to the first collider not on the robot, or Infinity. */
function gapTo(w: World, own: Set<number>, at: V3, dir: V3, max: number): number {
  const hit = w.physics.castRay(
    new RAPIER.Ray(at, dir),
    max,
    true,
    undefined,
    undefined,
    undefined,
    undefined,
    (c) => {
      const b = c.parent();
      return !(b && own.has(b.handle)) && !c.isSensor();
    },
  );
  return hit ? hit.timeOfImpact : Infinity;
}
