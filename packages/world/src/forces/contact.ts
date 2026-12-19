import type { Collider, RigidBody } from "@dimforge/rapier3d-compat";
import { dot, rotate, type V3 } from "../math";
import { STEP_S, type World } from "../world";

/*
 * Shared pieces of the custom contact friction models (rollerWheel, track). Their colliders
 * are frictionless in Rapier, so Rapier only pushes them out of the floor (the normal force);
 * the model adds the friction itself, as impulses before each step, along the directions the
 * mechanism allows. The normal force of each contact point is the impulse Rapier's solver put
 * there in the previous step.
 */

export const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const cross = (a: V3, b: V3): V3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const norm = (a: V3) => Math.hypot(a.x, a.y, a.z);
export const unit = (a: V3): V3 => scale(a, 1 / (norm(a) || 1));
/** `v` with its component along unit `n` removed. */
export const tangent = (v: V3, n: V3): V3 => sub(v, scale(n, dot(v, n)));

/** One touching contact point of a collider: world position, unit normal out of the ground, N. */
export interface ContactPoint {
  at: V3;
  /** Points from the other collider into this one (out of the floor, for a wheel on it). */
  normal: V3;
  /** Normal force in the previous step, N. */
  force: number;
  other: Collider;
}

/**
 * Touching contact points of `mine` with anything but the robot's own bodies and sensors.
 * Contacts with no normal impulse (predicted, not yet touching) are skipped.
 */
export function contactsOf(w: World, mine: Collider, own: Set<number>): ContactPoint[] {
  const out: ContactPoint[] = [];
  w.physics.contactPairsWith(mine, (other) => {
    if (other.isSensor()) return;
    const parent = other.parent();
    if (parent && own.has(parent.handle)) return;
    w.physics.contactPair(mine, other, (m, flipped) => {
      // The manifold's normal points from its first collider to its second; when flipped, the
      // first is `other`, so it already points into `mine`.
      const n = m.normal();
      const normal = flipped ? { x: n.x, y: n.y, z: n.z } : { x: -n.x, y: -n.y, z: -n.z };
      // Point 1 is in the local frame of the manifold's first collider: `other` when flipped.
      const owner = flipped ? other : mine;
      const t = owner.translation(),
        q = owner.rotation();
      for (let i = 0; i < m.numContacts(); i++) {
        const impulse = m.contactImpulse(i);
        if (!(impulse > 0)) continue;
        const local = m.localContactPoint1(i);
        if (!local) continue;
        out.push({ at: add(t, rotate(q, local)), normal, force: impulse / STEP_S, other });
      }
    });
  });
  return out;
}

/**
 * Inverse effective mass of `body` at world point `at` along unit direction `d`:
 * 1/m + (r × d)ᵀ I⁻¹ (r × d), with r from the centre of mass. An impulse of slip/w stops a
 * slip of the free body at that point in one step; joints only add mass, so it never overshoots.
 */
export function inverseMassAt(body: RigidBody, at: V3, d: V3): number {
  if (!body.isDynamic()) return 0;
  const r = sub(at, body.worldCom());
  const k = cross(r, d);
  const I = body.effectiveWorldInvInertia();
  const ik = {
    x: I.m11 * k.x + I.m12 * k.y + I.m13 * k.z,
    y: I.m12 * k.x + I.m22 * k.y + I.m23 * k.z,
    z: I.m13 * k.x + I.m23 * k.y + I.m33 * k.z,
  };
  return body.invMass() + dot(k, ik);
}

/** Applies `impulse` at `at` to `body` and the opposite to the other side if it is dynamic. */
export function applyPair(body: RigidBody, other: Collider, at: V3, impulse: V3): void {
  body.applyImpulseAtPoint(impulse, at, true);
  const ob = other.parent();
  if (ob?.isDynamic()) ob.applyImpulseAtPoint(scale(impulse, -1), at, true);
}

/** Velocity of a contact point of `body` relative to the other side's surface there. */
export function slipVelocity(body: RigidBody, other: Collider, at: V3): V3 {
  const v = body.velocityAtPoint(at);
  const ob = other.parent();
  const o = ob && !ob.isFixed() ? ob.velocityAtPoint(at) : { x: 0, y: 0, z: 0 };
  return sub(v, o);
}

/** Combined friction of two surfaces, Rapier's default rule (the average). */
export const combine = (mu: number, other: Collider) => (mu + other.friction()) / 2;
