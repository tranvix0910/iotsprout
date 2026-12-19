import type { RigidBody } from "@dimforge/rapier3d-compat";
import { rotate, type V3 } from "../math";
import { jointAngle, STEP_S, type World, type WorldPlugin } from "../world";

/*
 * The rocker-bogie differential (W8). On a Mars rover a bar (or a gearbox) across the deck links
 * the two rockers so that when one rocker tips up by θ the other tips down by θ, and the body
 * pitches by their average. Every wheel then keeps its share of the weight on rough ground.
 *
 * Here the link is a stiff torsion spring with a damper between the two rocker angles, measured
 * from the rest pose relative to the body:
 *
 *   e = θ_L + θ_R        τ = −k·e − c·(ω_L + ω_R)
 *
 * Both rockers get τ about their shared axis and the body gets −2τ, so the link adds no net
 * torque to the robot (Newton's third law), as a real differential bar does. The torque goes in
 * as an angular impulse τ·dt each 1 ms step.
 *
 * Known limits: the link is a spring (a few hundredths of a degree of give under the rover's own
 * weight), not an exact constraint; the bar's own mass and friction are ignored; both rockers
 * must turn about the same axis in the body frame (+z for a rover).
 */

/** Torsion stiffness (N·m/rad) and damping (N·m·s/rad), stable at a 1 ms step for rovers of 0.3–5 kg. */
export const DIFFERENTIAL_STIFFNESS = 40;
export const DIFFERENTIAL_DAMPING = 0.4;

/** The link torque on each rocker for rocker angles and rates (rad, rad/s) about the shared axis. */
export function differentialTorque(
  left: number,
  right: number,
  leftRate: number,
  rightRate: number,
  k = DIFFERENTIAL_STIFFNESS,
  c = DIFFERENTIAL_DAMPING,
): number {
  return -k * (left + right) - c * (leftRate + rightRate);
}

const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;

/** Holds the rockers `left` and `right` (joint ids of the robot spec) equal and opposite. */
export function differentialPlugin(ids: { left: string; right: string }): WorldPlugin {
  let rockers: { body: RigidBody; parent: RigidBody; axis: V3 }[] = [];
  return {
    name: "differential",
    setup(w: World) {
      rockers = [ids.left, ids.right].map((id) => {
        const j = w.robotSpec.joints.find((x) => x.id === id)!;
        const n = Math.hypot(...j.axis) || 1;
        return {
          body: w.bodies.get(j.child)!,
          parent: w.bodies.get(j.parent)!,
          axis: { x: j.axis[0] / n, y: j.axis[1] / n, z: j.axis[2] / n },
        };
      });
    },
    beforeStep() {
      const [l, r] = rockers;
      if (!l || !r) return;
      const axis = rotate(l.parent.rotation(), l.axis);
      const rate = (x: (typeof rockers)[number]) =>
        dot(sub(x.body.angvel(), x.parent.angvel()), axis);
      const tau = differentialTorque(
        jointAngle(l.parent, l.body, l.axis),
        jointAngle(r.parent, r.body, r.axis),
        rate(l),
        rate(r),
      );
      const impulse = {
        x: axis.x * tau * STEP_S,
        y: axis.y * tau * STEP_S,
        z: axis.z * tau * STEP_S,
      };
      l.body.applyTorqueImpulse(impulse, true);
      r.body.applyTorqueImpulse(impulse, true);
      l.parent.applyTorqueImpulse(
        { x: -2 * impulse.x, y: -2 * impulse.y, z: -2 * impulse.z },
        true,
      );
    },
  };
}
