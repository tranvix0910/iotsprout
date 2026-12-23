import type { RigidBody } from "@dimforge/rapier3d-compat";
import type { PlacedPart, RobotSpec } from "@iotsprout/robot";
import { rotors as pairRotors } from "@iotsprout/robot";
import { dot, rotate, type V3 } from "./math";
import {
  ROTOR_DRAG,
  rotorConstants,
  rotorCurrent,
  rotorSpeedStep,
  rotorTargetSpeed,
  rotorThrust,
  rotorTorque,
  type RotorConstants,
} from "./forces/rotor";
import { bodyDrag, Gusts } from "./forces/wind";
import type { WorldPlugin } from "./world";

/*
 * Flight in the world (T15.21): every brushless motor with a propeller on a robot becomes a
 * rotor that pushes its body with forces/rotor.ts, the wind of the WorldSpec (forces/wind.ts)
 * blows on the robot, and scripted motor failures cut rotors. Applied as impulses each 1 ms
 * step (force × dt), after the actuator bridge has set the ESC throttles.
 */

/** Supply without a battery on the robot: a 3S pack's nominal voltage. */
const BENCH_VOLTS = 11.1;

export interface RotorState {
  /** The motor part instance id. */
  id: string;
  /** The world input with its throttle 0–1: the ESC on the canvas ("esc1"), else the motor id. */
  input: string;
  /** Speed, rad/s. */
  speed: number;
  /** Thrust in the last step, N. */
  thrust: number;
  /** A scripted failure has stopped it. */
  failed: boolean;
  readonly constants: RotorConstants;
  /** Rotor centre in its body's frame, and thrust axis (unit) in that frame. */
  readonly at: V3;
  readonly axis: V3;
  /** +1 if the frame is twisted counter-clockwise (a clockwise prop), −1 otherwise. */
  readonly twist: number;
  readonly body: RigidBody;
}

const v = (a: readonly number[]): V3 => ({ x: a[0]!, y: a[1]!, z: a[2]! });
const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const cross = (a: V3, b: V3): V3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

/** The rotors of a robot, from its placed parts (a motor paired with the prop on it). */
export function buildRotors(
  spec: RobotSpec,
  placed: PlacedPart[],
  bodies: Map<string, RigidBody>,
): RotorState[] {
  const origin = new Map(spec.bodies.map((b) => [b.id, b.at]));
  return pairRotors(placed).map(({ motor, prop }) => {
    const at = origin.get(prop.body)!;
    const link = motor.instance.link;
    // The prop part's +y is its thrust axis; a prop mounted on a tilting body tilts with it.
    const q = { x: prop.rot[0], y: prop.rot[1], z: prop.rot[2], w: prop.rot[3] };
    return {
      id: motor.instance.id,
      input: link?.driver ?? link?.motor ?? motor.instance.id,
      speed: 0,
      thrust: 0,
      failed: false,
      constants: rotorConstants(motor.def.brushless!, prop.def.prop!),
      at: sub(v(prop.at), v(at)),
      axis: rotate(q, { x: 0, y: 1, z: 0 }),
      twist: prop.def.prop!.ccw ? -1 : 1,
      body: bodies.get(prop.body)!,
    };
  });
}

/** Robot frontal areas for body drag, m²: [y·z, x·z, x·y] of its bounding box. */
export type DragAreas = V3;

/**
 * The flight plugin: rotors, scripted failures, wind gusts and body drag. `wind` on the world
 * is the air velocity this step (steady + gust), for the wind sensor and the page.
 */
export function flightPlugin(rotors: RotorState[], areas: DragAreas, dt: number): WorldPlugin {
  let gusts: Gusts | undefined;
  let rotorAmps = 0;
  return {
    name: "flight",
    setup(w) {
      const g = w.spec.wind?.gust ?? 0;
      if (g > 0) gusts = new Gusts(g, w.physicsRng);
    },
    beforeStep(w) {
      const steady = v(w.spec.wind?.velocity ?? [0, 0, 0]);
      const air = gusts ? add(steady, gusts.step(dt)) : steady;
      w.wind = air;
      for (const f of w.spec.rotorFailures)
        if (w.steps >= f.atMs)
          for (const r of rotors) if (r.input === f.rotor || r.id === f.rotor) r.failed = true;

      // The rotors' own current from the last step sags the pack too (the wheel motors' current
      // is already in battery.current).
      const b = w.battery;
      const volts = b ? b.voltage(b.current + rotorAmps) : BENCH_VOLTS;
      rotorAmps = 0;
      for (const r of rotors) {
        const throttle = r.failed ? 0 : w.input(r.input);
        r.speed = rotorSpeedStep(
          r.constants,
          r.speed,
          rotorTargetSpeed(r.constants, throttle, volts),
          dt,
        );
        const q = r.body.rotation();
        const t = r.body.translation();
        const arm = rotate(q, r.at);
        const at = add(t, arm);
        const axis = rotate(q, r.axis);
        const vel = add(r.body.linvel(), cross(r.body.angvel(), arm));
        const rel = sub(vel, air); // the rotor's speed through the air
        const axial = dot(rel, axis);
        // Ground effect only for a rotor blowing at the floor (not a plane's tractor prop).
        const height = axis.y > 0.7 ? at.y - w.floorHeight(at.x, at.z) : Infinity;
        const thrust = rotorThrust(r.constants, r.speed, axial, height);
        const inPlane = sub(rel, scale(axis, axial));
        const force = add(scale(axis, thrust), scale(inPlane, -ROTOR_DRAG * thrust));
        r.thrust = thrust;
        r.body.applyImpulseAtPoint(scale(force, dt), at, true);
        // The motor's reaction twists whatever it is bolted to; a rotor on a tilting mount (a
        // tricopter tail, a coaxial gimbal) passes it through stiff servos to the frame. Apply it
        // to the root body directly: through a chain of joints Rapier's position correction
        // would leak part of it into the frame's heading where no gyro sees it.
        w.chassis.applyTorqueImpulse(
          scale(axis, r.twist * rotorTorque(r.constants, r.speed) * dt),
          true,
        );
        w.forces.set(r.id, { at, force });
        rotorAmps += rotorCurrent(r.constants, r.speed, volts);
      }
      b?.add(rotorAmps, dt);

      // Body drag on the root body, from the air speed in its own frame.
      const c = w.chassis;
      const q = c.rotation();
      const rel = sub(c.linvel(), air);
      const inv = { x: -q.x, y: -q.y, z: -q.z, w: q.w };
      const local = rotate(inv, rel);
      const d = bodyDrag(scale(local, -1), areas);
      c.applyImpulse(scale(rotate(q, d), dt), true);
    },
  };
}
