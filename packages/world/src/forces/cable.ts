import type { RigidBody } from "@dimforge/rapier3d-compat";
import type { CableSpec } from "@iotsprout/robot";
import { RAPIER } from "../rapier";
import { STEP_S, type WorldPlugin } from "../world";
import { dcMotorConstants, type DcMotorConstants } from "./dcMotor";

/**
 * Cable climbing (X2). Spring-loaded friction wheels squeeze a vertical cable; their motors
 * turn them, and friction between wheel and cable lifts the robot. Each of the n wheels presses
 * on the cable with clamp force N, so the most friction the clamp can give is F_max = n·μ·N
 * (Coulomb). Below that the wheels roll on the cable without slipping, and the robot moves at
 * the wheel rim speed v = ω·r; above it (too heavy a robot, too weak a clamp) the wheels spin and
 * the robot slides down.
 *
 * The robot body rides on the cable: a prismatic joint to the world along +y through the spawn
 * point stands in for the cable threaded through the clamp. Each step the wheel speed and the
 * robot's speed are solved together, semi-implicitly as in the conveyor model:
 *
 *   rolling:  (J_w·n + m·r²)·ω′ = J_w·n·ω + n·(k_t·V/R − b·ω′)·Δt + m·r·v − m·g·r·Δt
 *
 * with b = k_t·k_e/R (forces/dcMotor.ts). That gives the cable force F = m·(v′ − v)/Δt + m·g;
 * if |F| > F_max the wheels slip, F is capped at ±F_max, and wheel and robot speeds are solved
 * apart. The cable force is applied to the robot body as an impulse along the cable.
 *
 * Known limits: the cable is straight, vertical and rigid (no sway, stretch or wind); the clamp
 * force is constant (no spring travel); rolling resistance of the urethane wheels is ignored;
 * the robot cannot rotate about the cable (the prismatic joint locks it), so a load hung off to
 * one side does not twist it; the clamp motors read the battery's voltage but do not drain it.
 */

/** Wheel and gearbox inertia at the wheel, kg·m² (a 30 mm urethane wheel on an N20). */
const J_WHEEL = 2e-6;

export interface CableState {
  /** Wheel speed, rad/s (positive climbs). */
  omega: number;
  /** Force the wheels put on the robot along the cable, N (positive up). */
  force: number;
  /** Whether the wheels slipped on the cable this step. */
  slipping: boolean;
  /** Motor current per wheel, A. */
  current: number;
}

/** Most friction n clamped wheels give on the cable, N. */
export const cableGrip = (wheels: number, mu: number, clamp: number) => wheels * mu * clamp;

/**
 * One 1 ms step of the wheels and the robot on the cable. `v` is the robot's speed up the cable,
 * m/s, `mass` its mass; returns the new wheel speed and the cable force on the robot.
 */
export function cableStep(
  c: DcMotorConstants,
  volts: number,
  omega: number,
  v: number,
  p: { wheels: number; radius: number; grip: number; mass: number; gravity: number },
  dt = STEP_S,
): { omega: number; force: number; slipping: boolean } {
  const { wheels: n, radius: r, grip, mass: m, gravity: g } = p;
  const drive = (c.kt * volts) / c.resistance;
  const b = (c.kt * c.ke) / c.resistance;
  // Rolling: wheel rim and robot move together, v′ = ω′·r.
  const roll =
    (J_WHEEL * n * omega + n * drive * dt + m * r * v - m * g * r * dt) /
    (J_WHEEL * n + n * b * dt + m * r * r);
  const force = (m * (roll * r - v)) / dt + m * g;
  if (Math.abs(force) <= grip) return { omega: roll, force, slipping: false };
  // Slipping: kinetic friction ±grip opposes the slip; each wheel feels its share.
  const f = Math.sign(force) * grip;
  const w = (J_WHEEL * omega + (drive - (f / n) * r) * dt) / (J_WHEEL + b * dt);
  return { omega: w, force: f, slipping: true };
}

export function cablePlugin(
  specs: CableSpec[],
  states: Map<string, CableState> = new Map(),
): WorldPlugin {
  const clamps: {
    spec: CableSpec;
    body: RigidBody;
    constants: DcMotorConstants;
    params: { radius: number; grip: number };
    state: CableState;
  }[] = [];
  return {
    name: "cable",
    setup(w) {
      for (const spec of specs) {
        const pose = w.partPoses.get(spec.part)!;
        const cable = pose.part.def.cable!;
        const body = pose.body;
        const motor = spec.drive.motor
          ? w.partPoses.get(spec.drive.motor)?.part.def.motor
          : undefined;
        const params = spec.drive.params ?? motor!;
        // The cable: the body slides along world +y only, through where it spawned.
        const t = body.translation();
        const anchor = w.physics.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(t.x, t.y, t.z),
        );
        w.physics
          .createImpulseJoint(
            RAPIER.JointData.prismatic(
              { x: 0, y: 0, z: 0 },
              { x: 0, y: 0, z: 0 },
              { x: 0, y: 1, z: 0 },
            ),
            anchor,
            body,
            true,
          )
          .setContactsEnabled(false);
        const state = { omega: 0, force: 0, slipping: false, current: 0 };
        states.set(spec.part, state);
        clamps.push({
          spec,
          body,
          constants: dcMotorConstants(params),
          params: {
            radius: cable.wheelRadius,
            grip: cableGrip(spec.wheels, cable.friction, cable.clampForce),
          },
          state,
        });
      }
    },
    beforeStep(w) {
      const mass = w.robotBodies.reduce((sum, b) => sum + b.mass(), 0);
      for (const c of clamps) {
        const input = c.spec.drive.input ?? c.spec.part;
        const duty = Math.max(-1, Math.min(1, w.input(input)));
        const volts = duty * (w.battery?.voltage() ?? c.constants.ratedVolts);
        const v = c.body.linvel().y;
        const r = cableStep(c.constants, volts, c.state.omega, v, {
          wheels: c.spec.wheels,
          radius: c.params.radius,
          grip: c.params.grip,
          mass,
          gravity: w.spec.gravity,
        });
        c.state.omega = r.omega;
        c.state.force = r.force;
        c.state.slipping = r.slipping;
        c.state.current = (volts - c.constants.ke * r.omega) / c.constants.resistance;
        c.body.applyImpulse({ x: 0, y: r.force * STEP_S, z: 0 }, true);
        w.forces.set(`cable:${c.spec.part}`, {
          at: c.body.translation(),
          force: { x: 0, y: r.force, z: 0 },
        });
      }
    },
  };
}
