import type { Collider } from "@dimforge/rapier3d-compat";
import type { BeltSpec } from "@iotsprout/robot";
import { dot, rotate, type V3 } from "../math";
import { RAPIER } from "../rapier";
import { STEP_S, type World, type WorldPlugin } from "../world";
import { dcMotorConstants } from "./dcMotor";

/**
 * A belt conveyor (R9). The belt is the first primitive of the conveyor part, a flat box whose
 * top surface moves at v = ω·r: ω the drive motor's shaft speed, r the roller radius. Objects
 * on it are carried by Coulomb friction against the moving surface (Meriam and Kraige,
 * "Engineering Mechanics: Dynamics", ch. 6): each step, for every body touching the belt, the
 * slip velocity u = v_object − v_belt (in the belt plane) is removed by an impulse J = −m·u
 * capped at μ·m·g·Δt, so an object at rest on the belt speeds up at μ·g until it rides along,
 * and an object pushed across the belt (by a pusher arm) feels kinetic friction μ·m·g. The
 * belt's own Rapier friction is 0, so this is the only friction it applies.
 *
 * The motor (forces/dcMotor.ts) turns the rollers through its gearbox: J_eff·dω/dt =
 * τ_motor(V, ω) − r·F_belt, solved semi-implicitly (the motor's viscous term b = k_t·k_e/R taken
 * at the new speed) so the 1 ms step is stable. J_eff lumps the two rollers and the belt.
 *
 * Known limits: the normal force is taken as m·g (a level belt, objects resting on it, not
 * pressed down); rollers and belt do not stretch or slip on each other; the belt's top run is
 * the only moving surface (objects touching the rollers or the frame see a still surface).
 */

/** Rollers and belt referred to the motor output shaft, kg·m² (two 30 mm aluminium rollers). */
const J_EFF = 2e-4;

interface Belt {
  spec: BeltSpec;
  collider: Collider;
  radius: number;
  friction: number;
  /** Belt direction (+x of the part) in the part's body frame. */
  dir: V3;
  constants: ReturnType<typeof dcMotorConstants>;
  input: string;
  /** Motor shaft speed, rad/s. */
  omega: number;
}

/** Belt surface speeds by conveyor part id, m/s, for telemetry and tests. */
export type BeltSpeeds = Map<string, number>;

export function conveyorPlugin(belts: BeltSpec[]): WorldPlugin & { speeds: BeltSpeeds } {
  const state: Belt[] = [];
  const speeds: BeltSpeeds = new Map();
  return {
    name: "conveyor",
    speeds,
    setup(w) {
      for (const spec of belts) {
        const pose = w.partPoses.get(spec.part)!;
        const def = pose.part.def;
        const collider = w.partColliders.get(spec.part)![0]!;
        collider.setFriction(0);
        collider.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
        const motorDef = spec.drive.motor
          ? w.partPoses.get(spec.drive.motor)?.part.def.motor
          : undefined;
        const params = spec.drive.params ?? motorDef!;
        state.push({
          spec,
          collider,
          radius: def.belt!.rollerRadius,
          friction: def.belt!.friction,
          dir: rotate(pose.rot, { x: 1, y: 0, z: 0 }),
          constants: dcMotorConstants(params),
          input: spec.drive.input ?? spec.part,
          omega: 0,
        });
      }
    },
    beforeStep(w) {
      const g = w.spec.gravity;
      for (const b of state) {
        const c = b.constants;
        const duty = Math.max(-1, Math.min(1, w.input(b.input)));
        const volts = duty * (w.battery?.voltage() ?? c.ratedVolts);
        const body = b.collider.parent()!;
        const dir = rotate(body.rotation(), b.dir);
        const v = b.omega * b.radius;
        // Friction on everything resting on the belt, and its reaction on the belt.
        let reaction = 0;
        w.physics.contactPairsWith(b.collider, (other) => {
          const ob = other.parent();
          if (!ob || !ob.isDynamic()) return;
          let touching = false;
          w.physics.contactPair(b.collider, other, (m) => {
            if (m.numContacts() > 0) touching = true;
          });
          if (!touching) return;
          const m = ob.mass();
          const lv = ob.linvel();
          const up = rotate(body.rotation(), { x: 0, y: 1, z: 0 });
          // Slip in the belt plane: the object's velocity minus the belt's, less the normal part.
          const u = { x: lv.x - dir.x * v, y: lv.y - dir.y * v, z: lv.z - dir.z * v };
          const n = dot(u, up);
          const t = { x: u.x - up.x * n, y: u.y - up.y * n, z: u.z - up.z * n };
          const slip = Math.hypot(t.x, t.y, t.z);
          if (slip < 1e-9) return;
          const j = Math.min(m * slip, b.friction * m * g * STEP_S);
          ob.applyImpulse({ x: (-t.x / slip) * j, y: (-t.y / slip) * j, z: (-t.z / slip) * j }, true);
          reaction += (dot(t, dir) / slip) * j;
        });
        // dcMotor's torque k_t·(V − k_e·ω)/R as drive − b·ω, with ω taken at the new step:
        // J·(ω′ − ω) = (k_t·V/R − b·ω′)·Δt + r·(friction impulse the objects put on the belt).
        const drive = (c.kt * volts) / c.resistance;
        const damping = (c.kt * c.ke) / c.resistance;
        b.omega = (J_EFF * b.omega + drive * STEP_S + b.radius * reaction) / (J_EFF + damping * STEP_S);
        speeds.set(b.spec.part, b.omega * b.radius);
      }
    },
  };
}
