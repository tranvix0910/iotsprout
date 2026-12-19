import type { RigidBody, UnitImpulseJoint } from "@dimforge/rapier3d-compat";
import { dot, rotate, type V3 } from "../math";
import { RAPIER } from "../rapier";
import { jointAngle, STEP_S, type World, type WorldPlugin } from "../world";
import { servoSpeed, servoTarget, slew, type ServoParams } from "./servo";
import { stepAngle, stepperSync, type StepperParams } from "./stepper";

/** A revolute joint between two bodies, as a servo or stepper output shaft. */
export interface ShaftMount {
  parent: RigidBody;
  child: RigidBody;
  /** Joint position in each body's frame. */
  anchorParent: V3;
  anchorChild: V3;
  /** Rotation axis (slide direction for a prismatic joint), the same in both frames at rest. */
  axis: V3;
  /**
   * A prismatic joint: metres of travel per motor revolution (belt pulley, lead screw, rack).
   * The motor's angle θ moves the joint by x = θ·lead/2π, its torque T pushes with
   * F = T·2π/lead (an ideal, lossless screw or belt). Absent: a revolute joint on the shaft.
   */
  lead?: number;
  /** Joint travel limits: radians for a revolute joint, metres for a prismatic one. */
  limits?: [number, number];
}

/** Motor radians per joint unit: 1 on a revolute joint, 2π/lead on a prismatic one. */
const ratio = (m: ShaftMount) => (m.lead ? (2 * Math.PI) / m.lead : 1);

/** A prismatic joint's travel along its axis, m (0 at rest). */
export function slide(m: ShaftMount): number {
  const at = (b: RigidBody, a: V3) => {
    const t = b.translation(),
      r = rotate(b.rotation(), a);
    return { x: t.x + r.x, y: t.y + r.y, z: t.z + r.z };
  };
  const p = at(m.parent, m.anchorParent),
    c = at(m.child, m.anchorChild);
  return dot({ x: c.x - p.x, y: c.y - p.y, z: c.z - p.z }, rotate(m.parent.rotation(), m.axis));
}

/** The motor shaft's angle, radians: the joint angle, or a prismatic joint's travel × ratio. */
const shaftAngle = (m: ShaftMount) =>
  m.lead ? slide(m) * ratio(m) : jointAngle(m.parent, m.child, m.axis);

/** Servo position-loop gains, N·m/rad and N·m·s/rad: the torque limit saturates within ~0.2°. */
const SERVO_STIFFNESS = 50;
const DAMPING = 2;

function shaft(world: World, m: ShaftMount, maxTorque: number): UnitImpulseJoint {
  const data = m.lead
    ? RAPIER.JointData.prismatic(m.anchorParent, m.anchorChild, m.axis)
    : RAPIER.JointData.revolute(m.anchorParent, m.anchorChild, m.axis);
  if (m.limits) {
    data.limitsEnabled = true;
    data.limits = m.limits;
  }
  const j = world.physics.createImpulseJoint(data, m.parent, m.child, true) as UnitImpulseJoint;
  j.setContactsEnabled(false);
  j.configureMotorModel(RAPIER.MotorModel.ForceBased);
  j.setMotorMaxForce(maxTorque * ratio(m));
  return j;
}

/**
 * Sets the joint motor from motor-shaft quantities (radians, rad/s, N·m/rad, N·m·s/rad),
 * converted to joint units: on a prismatic joint x = θ/g, v = ω/g, k_x = k_θ·g², c_x = c_θ·g².
 */
function drive(j: UnitImpulseJoint, m: ShaftMount, pos: number, vel: number, k: number, c: number) {
  const g = ratio(m);
  j.configureMotor(pos / g, vel / g, k * g * g, c * g * g);
}

/** Wraps an angle into (−π, π]. */
const wrapPi = (a: number) => a - 2 * Math.PI * Math.ceil((a - Math.PI) / (2 * Math.PI));

/**
 * Rapier compares a position target with the joint's angle wrapped to one turn, so a target
 * several turns away makes it pull the wrong way. Give it the target as an offset from its own
 * wrapped angle: `angle` is the continuous joint angle we track, `target` the continuous goal.
 */
function nearTarget(m: ShaftMount, angle: number, target: number): number {
  // A prismatic joint's position is not wrapped: give the target as it is.
  if (m.lead) return target;
  return wrapPi(jointAngle(m.parent, m.child, m.axis)) + (target - angle);
}

/**
 * Drives a joint like a hobby servo (forces/servo.ts). Input `input` is the pulse width in µs;
 * until the first pulse the servo holds `startDeg`. `zeroDeg` is the servo angle at the joint's
 * rest pose (angle 0), e.g. range/2 for a robot built with its servos centred. `state.setPoint`
 * is the servo's angle in degrees; `state.angle` is the joint's, in the same degrees.
 * `linkage` maps the servo's angle from centre to the joint's (a steering linkage, degrees);
 * without one the joint turns with the servo horn.
 */
export function servoPlugin(
  input: string,
  params: ServoParams,
  mount: ShaftMount,
  startDeg = params.range / 2,
  zeroDeg = 0,
  linkage: (deg: number) => number = (d) => d,
) {
  let joint: UnitImpulseJoint | undefined;
  const state = { setPoint: startDeg, angle: zeroDeg };
  const plugin: WorldPlugin = {
    name: `servo:${input}`,
    setup(w) {
      joint = shaft(w, mount, params.stallTorque);
    },
    beforeStep(w) {
      const pulse = w.input(input, NaN);
      const target = Number.isNaN(pulse) ? startDeg : servoTarget(params, pulse);
      const before = linkage(state.setPoint - zeroDeg);
      state.setPoint = slew(state.setPoint, target, servoSpeed(params), STEP_S);
      const goal = linkage(state.setPoint - zeroDeg);
      // Feed the slew rate forward, so damping does not make the arm lag the set point.
      const rate = state.setPoint === target ? 0 : (goal - before) / STEP_S;
      drive(
        joint!,
        mount,
        nearTarget(mount, ((state.angle - zeroDeg) * Math.PI) / 180, (goal * Math.PI) / 180),
        (rate * Math.PI) / 180,
        SERVO_STIFFNESS,
        DAMPING,
      );
    },
    afterStep() {
      const raw = zeroDeg + (shaftAngle(mount) * 180) / Math.PI;
      state.angle += ((((raw - state.angle) % 360) + 540) % 360) - 180;
    },
  };
  return { plugin, state };
}

/**
 * Drives a joint like a stepper motor (forces/stepper.ts). Input `input` is the signed step
 * count from the driver. `state.slip` counts steps lost to overload (negative: rotor behind).
 */
export function stepperPlugin(input: string, params: StepperParams, mount: ShaftMount) {
  let joint: UnitImpulseJoint | undefined;
  const state = { slip: 0, angle: 0 };
  const plugin: WorldPlugin = {
    name: `stepper:${input}`,
    setup(w) {
      joint = shaft(w, mount, params.holdingTorque);
    },
    beforeStep(w) {
      const field = (w.input(input) + state.slip) * stepAngle(params);
      // Torque rises like T_h·sin(θ_err·π/2 / step): slope k = T_h·π/(2·step) at small errors.
      // Damping k·1 ms: the rotor rings and settles within a few ms, as a light stepper does.
      const k = (params.holdingTorque * Math.PI) / (2 * stepAngle(params));
      drive(joint!, mount, nearTarget(mount, state.angle, field), 0, k, k * STEP_S);
    },
    afterStep(w) {
      // jointAngle wraps at ±2π; follow it continuously, as the rotor turns many times.
      const raw = shaftAngle(mount);
      const turn = 2 * Math.PI;
      state.angle += ((((raw - state.angle) % turn) + 1.5 * turn) % turn) - turn / 2;
      state.slip = stepperSync(params, w.input(input), state.slip, state.angle);
    },
  };
  return { plugin, state };
}
