import type { PhysicsTelemetry } from "@iotsprout/sim-core";
import { headingOf, rotate, type Quat, type V3 } from "./math";
import { RAPIER } from "./rapier";
import { mountPose } from "./sensors/bridge";
import { mountQuat, reflectance } from "./sensors/physics";
import type { World } from "./world";
import { floorColorAt } from "./worldSpec";

type Vec3 = [number, number, number];
const arr = (v: V3): Vec3 => [v.x, v.y, v.z];
const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const deg = 180 / Math.PI;

/** How far each ray-type sensor looks along its axis, m (the bridge's ranges, T15.3). */
const RAY_RANGE: Record<string, number> = {
  sonar: 4.5,
  tof: 5,
  "ir-obstacle": 0.4,
  color: 0.05,
};

/** Heading, pitch (nose up +) and roll (right side down +) of an orientation, degrees. */
export function attitude(q: Quat): { heading: number; pitch: number; roll: number } {
  const f = rotate(q, { x: 1, y: 0, z: 0 });
  const right = rotate(q, { x: 0, y: 0, z: 1 });
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  return {
    heading: headingOf(q),
    pitch: Math.asin(clamp(f.y)) * deg,
    roll: Math.asin(clamp(-right.y)) * deg,
  };
}

/**
 * What the page shows about a running sandbox: the chassis state, the robot's centre of mass,
 * the actuator inputs, the battery, each sensor's ray (cast again here, so it shows exactly what
 * the sensor could see) and the force vectors force models reported in `world.forces`.
 * Read-only: it never changes the world or draws from world.rng, so runs stay deterministic.
 */
export function telemetry(w: World): PhysicsTelemetry {
  const c = w.chassis;
  const q = c.rotation();
  const t = c.translation();
  let mass = 0;
  let com = { x: 0, y: 0, z: 0 };
  for (const b of w.robotBodies) {
    const m = b.mass();
    mass += m;
    com = add(com, scale(b.worldCom(), m));
  }
  com = mass ? scale(com, 1 / mass) : t;
  const own = new Set(w.robotBodies.map((b) => b.handle));
  const sensors: PhysicsTelemetry["sensors"] = [];
  for (const s of w.robotSpec.sensors) {
    const pose = mountPose(w, s, mountQuat(s.yaw, s.pitch));
    const at = pose.at;
    const range = RAY_RANGE[s.kind];
    if (range !== undefined) {
      const dir = rotate(pose.q, { x: 1, y: 0, z: 0 });
      // A down-pointing IR sensor is a cliff sensor: it sees the floor (as in the bridge).
      const floor = s.kind === "tof" || s.kind === "color" || s.pitch < -45;
      const hit = w.physics.castRay(
        new RAPIER.Ray(at, dir),
        range,
        true,
        undefined,
        undefined,
        undefined,
        undefined,
        (col) => {
          const body = col.parent();
          if (body && own.has(body.handle)) return false;
          return floor || col.handle !== w.floorCollider.handle;
        },
      );
      const len = hit ? hit.timeOfImpact : range;
      sensors.push({
        part: s.part,
        kind: s.kind,
        from: arr(at),
        to: arr(add(at, scale(dir, len))),
        hit: !!hit,
        range: hit ? len : undefined,
      });
    } else if (s.kind === "line") {
      const floorY = w.floorHeight(at.x, at.z);
      const dark = reflectance(floorColorAt(w.spec, at.x, at.z)) < 0.5;
      sensors.push({
        part: s.part,
        kind: s.kind,
        from: arr(at),
        to: [at.x, floorY, at.z],
        hit: dark,
      });
    } else sensors.push({ part: s.part, kind: s.kind, from: arr(at), to: arr(at), hit: false });
  }
  const v = c.linvel();
  const om = c.angvel();
  return {
    step: w.steps,
    hash: w.trajectoryHash,
    position: arr(t),
    velocity: arr(v),
    angularVelocity: arr(om),
    ...attitude(q),
    com: arr(com),
    inputs: w.inputValues(),
    battery: w.battery ? { volts: w.battery.voltage(), soc: w.battery.soc } : undefined,
    sensors,
    vectors: [...w.forces].map(([id, f]) => ({ id, at: arr(f.at), force: arr(f.force) })),
    ...(w.beltSpeeds.size ? { belts: Object.fromEntries(w.beltSpeeds) } : {}),
  };
}
