import type { RevoluteImpulseJoint, RigidBody } from "@dimforge/rapier3d-compat";
import type { V3 } from "../math";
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
  /** Rotation axis, the same in both frames at angle 0. */
  axis: V3;
}

/** Servo position-loop gains, N·m/rad and N·m·s/rad: the torque limit saturates within ~0.2°. */
const SERVO_STIFFNESS = 50;
const DAMPING = 2;

function shaft(world: World, m: ShaftMount, maxTorque: number): RevoluteImpulseJoint {
  const j = world.physics.createImpulseJoint(
    RAPIER.JointData.revolute(m.anchorParent, m.anchorChild, m.axis),
    m.parent,
    m.child,
    true,
  ) as RevoluteImpulseJoint;
  j.setContactsEnabled(false);
  j.configureMotorModel(RAPIER.MotorModel.ForceBased);
  j.setMotorMaxForce(maxTorque);
  return j;
}

/** Wraps an angle into (−π, π]. */
const wrapPi = (a: number) => a - 2 * Math.PI * Math.ceil((a - Math.PI) / (2 * Math.PI));

/**
 * Rapier compares a position target with the joint's angle wrapped to one turn, so a target
 * several turns away makes it pull the wrong way. Give it the target as an offset from its own
 * wrapped angle: `angle` is the continuous joint angle we track, `target` the continuous goal.
 */
function nearTarget(m: ShaftMount, angle: number, target: number): number {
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
  let joint: RevoluteImpulseJoint | undefined;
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
      joint!.configureMotor(
        nearTarget(mount, ((state.angle - zeroDeg) * Math.PI) / 180, (goal * Math.PI) / 180),
        (rate * Math.PI) / 180,
        SERVO_STIFFNESS,
        DAMPING,
      );
    },
    afterStep() {
      const raw = zeroDeg + (jointAngle(mount.parent, mount.child, mount.axis) * 180) / Math.PI;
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
  let joint: RevoluteImpulseJoint | undefined;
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
      joint!.configureMotorPosition(nearTarget(mount, state.angle, field), k, k * STEP_S);
    },
    afterStep(w) {
      // jointAngle wraps at ±2π; follow it continuously, as the rotor turns many times.
      const raw = jointAngle(mount.parent, mount.child, mount.axis);
      const turn = 2 * Math.PI;
      state.angle += ((((raw - state.angle) % turn) + 1.5 * turn) % turn) - turn / 2;
      state.slip = stepperSync(params, w.input(input), state.slip, state.angle);
    },
  };
  return { plugin, state };
}
