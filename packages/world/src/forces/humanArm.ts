import type { RigidBody } from "@dimforge/rapier3d-compat";
import type { MuscleSpec } from "@iotsprout/robot";
import { dot, rotate, type V3 } from "../math";
import { STEP_S, type WorldPlugin } from "../world";

/**
 * The wearer (X5 exoskeleton, X6 prosthetic hand). A muscle's activation a(t), 0 to 1, follows a
 * script of phases: each phase ramps linearly to its level over `rampMs`, then holds it until the
 * phase's `ms` are up. Activation is what an EMG sensor picks up (sensors/bridge.ts) and, for a
 * muscle that drives a joint, what makes torque:
 *
 *   τ_muscle = a · τ_max − c · ω
 *
 * about the joint's axis. The linear torque–activation relation is the usual first model of a
 * muscle under isometric conditions (Winter, "Biomechanics and Motor Control of Human Movement",
 * 4th ed., ch. 9, which also reports the EMG envelope rising roughly in proportion to force); c is
 * the passive damping of a relaxed joint. The forearm and hand are a rigid body hinged at the
 * elbow, with the mass and length of the anthropometric tables (the arm-forearm part), so gravity
 * on the forearm and on whatever the hand holds is the load the muscle and an exoskeleton servo
 * share. `state.torque` reports the muscle's torque each step, and `state.load` the torque
 * gravity puts on the joint, for the page and for tests.
 *
 * Known limits: one lumped muscle per joint (no biceps/triceps pair, no co-contraction); no
 * force–length or force–velocity curves, fatigue or activation dynamics beyond the scripted
 * ramps; the human's own reflexes do not react to the exoskeleton; the elbow is a perfect hinge.
 */

export interface MuscleState {
  /** Activation 0–1. */
  activation: number;
  /** Muscle torque about the joint, N·m (0 for a muscle without a joint). */
  torque: number;
  /** Gravity's torque on the joint's child body about the joint, N·m (positive along the axis). */
  load: number;
}

/** Activation at time `ms` of a muscle script (phases in order; the last level holds). */
export function activationAt(spec: Pick<MuscleSpec, "script" | "loop">, ms: number): number {
  const total = spec.script.reduce((s, p) => s + p.ms, 0);
  let t = spec.loop && total > 0 ? ms % total : ms;
  let from = spec.loop ? spec.script.at(-1)!.level : 0;
  for (const p of spec.script) {
    if (t < p.ms) {
      const ramp = p.rampMs > 0 ? Math.min(1, t / p.rampMs) : 1;
      return from + (p.level - from) * ramp;
    }
    t -= p.ms;
    from = p.level;
  }
  return from;
}

/** Muscle torque from activation, peak torque and joint speed (rad/s). */
export const muscleTorque = (
  activation: number,
  maxTorque: number,
  damping: number,
  omega: number,
) => Math.min(1, Math.max(0, activation)) * maxTorque - damping * omega;

export function musclePlugin(
  muscles: MuscleSpec[],
  states: Map<string, MuscleState> = new Map(),
): WorldPlugin {
  const driven: {
    spec: MuscleSpec;
    state: MuscleState;
    joint?: { parent: RigidBody; child: RigidBody; axis: V3; anchor: V3 };
  }[] = [];
  return {
    name: "humanArm",
    setup(w) {
      for (const m of muscles) {
        const state = { activation: activationAt(m, 0), torque: 0, load: 0 };
        states.set(m.id, state);
        const j = m.joint ? w.robotSpec.joints.find((x) => x.id === m.joint) : undefined;
        if (!j) {
          driven.push({ spec: m, state });
          continue;
        }
        const pAt = w.robotSpec.bodies.find((b) => b.id === j.parent)!.at;
        const n = Math.hypot(...j.axis) || 1;
        driven.push({
          spec: m,
          state,
          joint: {
            parent: w.bodies.get(j.parent)!,
            child: w.bodies.get(j.child)!,
            axis: { x: j.axis[0] / n, y: j.axis[1] / n, z: j.axis[2] / n },
            anchor: { x: j.anchor[0] - pAt[0], y: j.anchor[1] - pAt[1], z: j.anchor[2] - pAt[2] },
          },
        });
      }
    },
    beforeStep(w) {
      for (const d of driven) {
        d.state.activation = activationAt(d.spec, w.steps);
        const j = d.joint;
        if (!j) continue;
        const axis = rotate(j.parent.rotation(), j.axis);
        const a = j.child.angvel(),
          b = j.parent.angvel();
        const omega = dot({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }, axis);
        const tau = muscleTorque(d.state.activation, d.spec.maxTorque, d.spec.damping, omega);
        d.state.torque = tau;
        const k = tau * STEP_S;
        j.child.applyTorqueImpulse({ x: axis.x * k, y: axis.y * k, z: axis.z * k }, true);
        if (j.parent.isDynamic())
          j.parent.applyTorqueImpulse({ x: -axis.x * k, y: -axis.y * k, z: -axis.z * k }, true);
        // Gravity's torque about the elbow: r × (m·g) along the axis, r from the joint to the COM.
        const pt = j.parent.translation();
        const an = rotate(j.parent.rotation(), j.anchor);
        const com = j.child.worldCom();
        const r = { x: com.x - pt.x - an.x, y: com.y - pt.y - an.y, z: com.z - pt.z - an.z };
        const f = -j.child.mass() * w.spec.gravity;
        d.state.load = dot({ x: -r.z * f, y: 0, z: r.x * f }, axis);
      }
    },
  };
}
