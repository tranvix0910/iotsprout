import type { Collider, RigidBody } from "@dimforge/rapier3d-compat";
import { dot, rotate, type V3 } from "../math";
import { STEP_S, type WorldPlugin } from "../world";
import {
  applyPair,
  contactsOf,
  cross,
  inverseMassAt,
  scale,
  slipVelocity,
  tangent,
  unit,
} from "./contact";

/**
 * Anisotropic Coulomb friction (X4 snake robot). A snake's belly scales, or the passive skids
 * of a snake robot, slide easily along the body and resist sliding sideways. That difference is
 * what makes serpentine (lateral undulation) gait move forward: each segment slides along its own
 * axis while the wave travels back, and the sideways grip turns the wave's push into forward
 * thrust (Hirose, "Biologically Inspired Robots: Snake-like Locomotors and Manipulators", 1993;
 * Transeth, Pettersen and Liljebäck, "A survey on snake robot modeling and locomotion",
 * Robotica 27, 2009, section 3).
 *
 * The part's colliders are frictionless in Rapier, which only holds them out of the floor. Each
 * step, at every contact, the slip velocity in the contact plane is split along the segment's
 * axis t (the part's +x) and across it (s = n × t), and each component gets its own friction
 * impulse that would stop it, capped by its own coefficient: |J_t| ≤ μ_along·N·Δt and
 * |J_s| ≤ μ_across·N·Δt. N is the contact's normal force from Rapier's solver in the previous
 * step, as in the roller wheel and track models (forces/contact.ts).
 *
 * Known limits: friction is a box (each direction capped on its own), not an ellipse, so a
 * diagonal slip can get up to √(μ_t² + μ_s²)·N; there is no static/kinetic difference and no
 * viscous term; the coefficients are the same on every floor (the floor's own friction is
 * ignored).
 */

export interface AnisotropicSkid {
  body: RigidBody;
  colliders: Collider[];
  /** The segment's axis in its body frame. */
  axis: V3;
  along: number;
  across: number;
}

/**
 * The friction impulse along one direction `d` that would stop slip `slip` at a point of inverse
 * effective mass `k`, shared by `share` contacts and capped at `limit`. Negative opposes `d`.
 */
export function frictionImpulse(slip: V3, d: V3, k: number, share: number, limit: number): number {
  if (!(k > 0) || !(limit > 0)) return 0;
  const j = -dot(slip, d) / (k * Math.max(1, share));
  return Math.max(-limit, Math.min(limit, j));
}

export function anisotropicPlugin(skids: AnisotropicSkid[]): WorldPlugin {
  return {
    name: "anisotropicFriction",
    beforeStep(w) {
      const own = new Set(w.robotBodies.map((b) => b.handle));
      for (const s of skids) {
        const axis = rotate(s.body.rotation(), s.axis);
        const contacts = s.colliders.flatMap((c) => contactsOf(w, c, own));
        for (const c of contacts) {
          const t = unit(tangent(axis, c.normal));
          const side = unit(cross(c.normal, t));
          const n = c.force * STEP_S;
          const slip = slipVelocity(s.body, c.other, c.at);
          for (const [d, mu] of [
            [t, s.along],
            [side, s.across],
          ] as const) {
            const j = frictionImpulse(
              slip,
              d,
              inverseMassAt(s.body, c.at, d),
              contacts.length,
              mu * n,
            );
            if (j !== 0) applyPair(s.body, c.other, c.at, scale(d, j));
          }
        }
      }
    },
  };
}
