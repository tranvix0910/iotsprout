import type { RigidBody } from "@dimforge/rapier3d-compat";
import type { LauncherSpec } from "@iotsprout/robot";
import { RAPIER } from "../rapier";
import { STEP_S, type WorldPlugin } from "../world";
import { partPoint } from "./tools";

/**
 * A flywheel ball launcher (R10). Two flywheels spin up toward duty·ω_max with the time
 * constant `spinUpS` (a first-order motor with a heavy wheel); a ball fed between them leaves
 * the muzzle at v₀ = η·ω·r along the muzzle's normal, η the share of rim speed it keeps
 * (slip and squash of a foam ball, about one half). In flight the ball feels gravity and
 * quadratic air drag F = −½·ρ·C_d·A·|v|·v (ρ = 1.204 kg/m³ at 20 °C; a sphere's C_d ≈ 0.47,
 * Hoerner, "Fluid-Dynamic Drag", ch. 3), so a light foam ball falls short of the vacuum range
 * v₀²·sin(2θ)/g. Each feed (input `trigger` rising past `threshold`) fires the next ball of
 * the magazine; the flywheels lose speed as the ball takes its energy (½·m·v₀²) from them.
 *
 * Balls are created at setup, parked under the floor and disabled, so the bodies the page
 * draws never change during a run; they are streamed as "projectile" bodies `<part>:ball<n>`.
 *
 * Known limits: no spin (Magnus lift) or wind; on the floor a constant rolling resistance
 * (C_rr = 0.3) stops the ball; the flywheel inertia is a fixed 2·10⁻⁵ kg·m²;
 * the ball leaves at once rather than rolling through the wheels; a ball fired while the wheels
 * are stopped just drops from the muzzle.
 */
export const AIR_DENSITY = 1.204;
const FLYWHEEL_J = 2e-5;
const PARKED_Y = -50;
/** Rolling-resistance coefficient of a foam ball on a floor. */
const ROLLING = 0.3;

export function launcherPlugin(spec: LauncherSpec): WorldPlugin {
  const balls: RigidBody[] = [];
  let omega = 0;
  let fired = 0;
  let trigger = NaN;
  let drag = 0;
  return {
    name: `launcher:${spec.part}`,
    setup(w) {
      const def = w.partPoses.get(spec.part)!.part.def.launcher!;
      const { radius, mass, cd } = def.ball;
      drag = 0.5 * AIR_DENSITY * cd * Math.PI * radius * radius;
      for (let i = 0; i < spec.balls; i++) {
        const body = w.physics.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(i * 0.1, PARKED_Y, 0)
            .setEnabled(false)
            .setCcdEnabled(true),
        );
        // A foam ball: little bounce. Rolling resistance is applied in beforeStep.
        w.physics.createCollider(
          RAPIER.ColliderDesc.ball(radius).setMass(mass).setFriction(0.8).setRestitution(0.2),
          body,
        );
        w.addBody(`${spec.part}:ball${i + 1}`, "projectile", body);
        balls.push(body);
      }
    },
    beforeStep(w) {
      const def = w.partPoses.get(spec.part)!.part.def.launcher!;
      const { radius, mass } = def.ball;
      const duty = Math.max(0, Math.min(1, w.input(spec.flywheel)));
      omega += ((duty * def.noLoadSpeed - omega) * STEP_S) / def.spinUpS;
      const t = w.input(spec.trigger, NaN);
      const rising = Number.isFinite(t) && t > spec.threshold && !(trigger > spec.threshold);
      trigger = t;
      if (rising && fired < balls.length) {
        const muzzle = partPoint(w, spec.part, {
          at: [0.035 + def.ball.radius, 0, 0],
          normal: [1, 0, 0],
        })!;
        const v0 = def.efficiency * omega * def.flywheelRadius;
        const b = balls[fired++]!;
        b.setEnabled(true);
        b.setTranslation(muzzle.at, true);
        b.setLinvel(
          { x: muzzle.normal.x * v0, y: muzzle.normal.y * v0, z: muzzle.normal.z * v0 },
          true,
        );
        // The ball's kinetic energy comes out of the flywheels: ½·J·ω² drops by ½·m·v₀².
        const e = 0.5 * FLYWHEEL_J * omega * omega - 0.5 * def.ball.mass * v0 * v0;
        omega = Math.sqrt(Math.max(0, (2 * e) / FLYWHEEL_J));
      }
      for (let i = 0; i < fired; i++) {
        const b = balls[i]!;
        const v = b.linvel();
        const speed = Math.hypot(v.x, v.y, v.z);
        const k = -drag * speed;
        b.addForce({ x: k * v.x, y: k * v.y, z: k * v.z }, true);
        // Rolling on the floor: resistance C_rr·m·g against the motion (a soft foam ball on
        // a floor, C_rr ≈ 0.3), so a ball that lands stops within a few tens of centimetres.
        const ground =
          b.translation().y - radius < w.floorHeight(b.translation().x, b.translation().z) + 0.002;
        const flat = Math.hypot(v.x, v.z);
        if (ground && flat > 1e-3) {
          const f = (ROLLING * mass * w.spec.gravity) / flat;
          b.addForce({ x: -f * v.x, y: 0, z: -f * v.z }, true);
        }
        if (i === fired - 1 && speed > 0.5)
          w.forces.set(`${spec.part}:drag`, {
            at: b.translation(),
            force: { x: k * v.x, y: k * v.y, z: k * v.z },
          });
      }
    },
    afterStep() {
      // addForce persists in Rapier until reset; drag is recomputed every step.
      for (let i = 0; i < fired; i++) balls[i]!.resetForces(true);
    },
  };
}

/** Vacuum range of a projectile, m: v₀²·sin(2θ)/g (θ in radians). */
export const vacuumRange = (v0: number, theta: number, g = 9.81) =>
  (v0 * v0 * Math.sin(2 * theta)) / g;
