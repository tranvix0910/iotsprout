import type { RigidBody } from "@dimforge/rapier3d-compat";
import { rotate, type V3 } from "../math";
import { STEP_S, type World, type WorldPlugin } from "../world";

/**
 * A coil-over suspension strut: a linear spring and a viscous damper in parallel along a
 * prismatic joint's axis (any vehicle dynamics text, e.g. Gillespie, "Fundamentals of Vehicle
 * Dynamics", ch. 6). With x the strut's extension from its rest length (positive: the wheel
 * pushed down, away from the chassis) and v its rate,
 *
 *   F = −k·x − c·v
 *
 * pushes the wheel and the chassis apart (F > 0) or together. At rest a corner carrying a
 * sprung mass m_s sags by m_s·g / k; the body bounces at f = √(k / m_s) / 2π and the damping
 * ratio is ζ = c / (2√(k·m_s)). The W3 car's 400 N/m and 6 N·s/m on ~0.15 kg per corner give
 * 3.6 mm of sag, 8 Hz and ζ ≈ 0.39, close to an RC car's oil shocks.
 *
 * The force is applied explicitly each 1 ms step, equal and opposite at the joint anchor on
 * both bodies, so it also rolls and pitches the chassis. The joint itself (Rapier) keeps the
 * wheel on its axis and stops it at the travel limits.
 *
 * Known limits: linear spring (no progressive rate, preload or bump stop rubber); viscous
 * damper with one rate for bump and rebound (real shocks are digressive and stiffer in
 * rebound); no anti-roll bar; explicit integration needs k·dt²/m ≪ 1 for the unsprung mass,
 * which holds for hobby cars at 1 ms (W3: 0.01).
 */
export function strutForce(stiffness: number, damping: number, x: number, v: number): number {
  return -stiffness * x - damping * v;
}

export interface Strut {
  id: string;
  parent: RigidBody;
  child: RigidBody;
  /** The joint anchor in each body's frame. */
  anchorParent: V3;
  anchorChild: V3;
  /** Slide axis in the parent frame (towards +extension). */
  axis: V3;
  stiffness: number;
  damping: number;
  /** Extension at the last step, m (for telemetry and tests). */
  extension: number;
}

const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;

/** Every strut's spring-damper, before each step. */
export function suspensionPlugin(struts: Strut[]): WorldPlugin {
  return {
    name: "suspension",
    beforeStep(_w: World) {
      for (const s of struts) {
        const pa = add(s.parent.translation(), rotate(s.parent.rotation(), s.anchorParent));
        const ca = add(s.child.translation(), rotate(s.child.rotation(), s.anchorChild));
        const axis = rotate(s.parent.rotation(), s.axis);
        // The joint's axis points up the strut, so the wheel moving down is negative along it.
        const x = -dot(sub(ca, pa), axis);
        const v = -dot(sub(s.child.velocityAtPoint(ca), s.parent.velocityAtPoint(pa)), axis);
        s.extension = x;
        // Positive F pushes the wheel down (−axis) and the chassis up (+axis).
        const j = strutForce(s.stiffness, s.damping, x, v) * STEP_S;
        s.child.applyImpulseAtPoint({ x: -axis.x * j, y: -axis.y * j, z: -axis.z * j }, ca, true);
        s.parent.applyImpulseAtPoint({ x: axis.x * j, y: axis.y * j, z: axis.z * j }, pa, true);
      }
    },
  };
}
