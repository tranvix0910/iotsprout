import type { Collider, RigidBody } from "@dimforge/rapier3d-compat";
import type { World, WorldPlugin } from "../world";

/**
 * A pneumatic or rubber RC tyre with the simplified Pacejka "magic formula" (Pacejka,
 * "Tire and Vehicle Dynamics", 3rd ed., section 4.3, with the curvature factor E = 0):
 *
 *   μ(σ) = D · sin(C · atan(B · σ))
 *
 * σ is the combined slip: the speed at which the tread slides over the ground at the contact
 * patch divided by the wheel's travel speed (it is tan α for pure cornering at slip angle α,
 * and the slip ratio κ for pure braking or wheelspin). D is the peak friction (the catalog's
 * `wheel.friction` times the floor's friction), C = 1.3 the shape factor of the lateral curve,
 * B = 12 the stiffness factor, so grip peaks at σ = tan(π / 2C) / B ≈ 0.22 (about 12° of slip
 * angle) and falls to D·sin(Cπ/2) ≈ 0.89 D when the tyre slides freely.
 *
 * Rapier solves the contact itself (stable at the 1 ms step even for a 30 g wheel): this model
 * sets the tyre collider's friction coefficient every step. While the tread grips (σ below the
 * peak) the contact gets the peak friction; once it breaks loose the friction follows the
 * falling side of the curve, so a car that corners too fast slides wide or spins and only grips
 * again when it slows, as a real car does.
 *
 * Known limits: below the peak the tyre grips like a rigid contact, so the linear part of the
 * curve (cornering stiffness, the small slip angle a tyre runs at in every corner) is not
 * modelled; the friction is isotropic (the same curve for lateral and longitudinal slip, no
 * friction ellipse); no load sensitivity, camber thrust, self-aligning torque, relaxation
 * length or rolling resistance; the contact point is taken straight below the axle, which
 * holds on flat floors and gentle ramps.
 */
export interface TireParams {
  /** Stiffness factor B. */
  b: number;
  /** Shape factor C. */
  c: number;
}

/** Pacejka's typical lateral values with E = 0. */
export const RC_TIRE: TireParams = { b: 12, c: 1.3 };

/** Speeds below this (m/s) count as this, so σ stays finite when the car stands still. */
const MIN_SPEED = 0.3;

/** Friction coefficient at combined slip σ for peak friction `peak` (the magic formula). */
export function magicFormula(sigma: number, peak: number, p: TireParams = RC_TIRE): number {
  return peak * Math.sin(p.c * Math.atan(p.b * Math.abs(sigma)));
}

/** The slip at which the magic formula peaks. */
export const peakSlip = (p: TireParams = RC_TIRE) => Math.tan(Math.PI / (2 * p.c)) / p.b;

/** Grip the contact gets: the peak while the tread grips, the falling curve once it slides. */
export function tireFriction(sigma: number, peak: number, p: TireParams = RC_TIRE): number {
  return Math.abs(sigma) <= peakSlip(p) ? peak : magicFormula(sigma, peak, p);
}

/**
 * Combined slip from the contact patch's sliding velocity and the wheel centre's velocity
 * over the ground (both horizontal, m/s).
 */
export function combinedSlip(slide: [number, number], travel: [number, number]): number {
  return Math.hypot(...slide) / Math.max(MIN_SPEED, Math.hypot(...travel));
}

/** A wheel with a tyre, found by the world from wheel parts of kind "tire". */
export interface Tire {
  /** The wheel part instance. */
  id: string;
  body: RigidBody;
  collider: Collider;
  radius: number;
  /** The part's peak friction factor (catalog `wheel.friction`). */
  peak: number;
  /** Combined slip σ in the last step. */
  slip: number;
  /** Friction coefficient the tyre factor gave the contact in the last step. */
  grip: number;
}

/**
 * Sets every tyre's friction from its slip before each step. The tyre collider combines its
 * friction with the floor's by multiplying, so grip = floor friction × tyre factor.
 */
export const tirePlugin: WorldPlugin = {
  name: "tire",
  beforeStep(w: World) {
    for (const t of w.tires) {
      const c = t.body.translation();
      // The contact patch: one radius straight down from the axle.
      const p = { x: c.x, y: c.y - t.radius, z: c.z };
      const v = t.body.linvel();
      const s = t.body.velocityAtPoint(p);
      t.slip = combinedSlip([s.x, s.z], [v.x, v.z]);
      t.grip = tireFriction(t.slip, t.peak);
      t.collider.setFriction(t.grip);
    }
  },
};
