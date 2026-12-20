import type { Collider } from "@dimforge/rapier3d-compat";
import { MifareClassic1k, parseUid, partDevice, type Engine } from "@iotsprout/sim-core";
import type { V3, Quat } from "../math";
import { rotate } from "../math";
import { RAPIER } from "../rapier";
import type { SensorMount } from "@iotsprout/robot";
import { WATER_DENSITY } from "../forces/buoyancy";
import type { BridgeFactory } from "../physicsFactory";
import { STEP_S, type World, type WorldPlugin } from "../world";
import { floorColorAt } from "../worldSpec";
import {
  bodyToChip,
  coneRays,
  courseAndSpeed,
  earthFieldBody,
  geoOf,
  isaPressure,
  isaTemperature,
  mountQuat,
  mul,
  reflectance,
  specificForce,
  toBody,
} from "./physics";

/*
 * The basic sensor bridge (T15.3): every millisecond, after the physics step, it reads the world
 * at each sensor mount of the RobotSpec and writes the inputs of that part's sim-core device
 * model. The firmware then reads the chip exactly as it would read a real one.
 *
 * Noise comes only from world.rng, so a run is deterministic. Defaults (scaled by a mount's
 * `noise`) follow each part's datasheet: HC-SR04 3 mm accuracy (σ 1.5 mm); MPU6050
 * accelerometer 400 µg/√Hz and gyro 0.005 °/s/√Hz noise density over a 260 Hz bandwidth, plus
 * a per-run bias drawn once (σ 5 mg and 0.5 °/s: a module after the usual offset calibration;
 * the raw datasheet tolerance is ±50 mg and ±20 °/s); BMP280 1.3 Pa RMS (standard resolution);
 * QMC5883L 2 mG RMS (0.2 µT); NEO-6M 2.5 m CEP as a slowly wandering error; VL53L0X 1.5 mm + 1 %.
 */

/** Slow sensors (GPS, barometer, colour) refresh every this many ms. */
const SLOW_MS = 20;

interface Fields {
  [key: string]: unknown;
}

/** A mount resolved against the world: its pose on the chassis and the device it feeds. */
interface Mounted {
  spec: SensorMount;
  device: Fields;
  /** Mount orientation relative to the chassis. */
  rot: Quat;
  update(w: World, state: State): void;
}

interface State {
  /** Chassis linear velocity at the previous step, for acceleration. */
  prevVel: V3 | undefined;
  /** Chassis acceleration, world frame, m/s². */
  accel: V3;
  /** Per-run IMU biases, drawn once. */
  bias: { accel: V3; gyro: V3 } | undefined;
}

const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });

/**
 * World pose of a sensor: its body (the chassis unless `body` names another, such as a servo
 * head) and its position in the robot frame at rest, taken relative to that body's rest origin.
 */
export function mountPose(w: World, m: SensorMount, rot: Quat): { at: V3; q: Quat } {
  const body = (m.body && w.bodies.get(m.body)) || w.chassis;
  const o = (m.body && w.robotSpec.bodies.find((b) => b.id === m.body)?.at) || [0, 0, 0];
  const t = body.translation();
  const q = body.rotation();
  const p = rotate(q, {
    x: m.position[0] - o[0],
    y: m.position[1] - o[1],
    z: m.position[2] - o[2],
  });
  return { at: add(t, p), q: mul(q, rot) };
}

/** Colliders of the robot itself, which its own sensors must not see. */
function ownBodies(w: World): Set<number> {
  return new Set(w.robotBodies.map((b) => b.handle));
}

/**
 * Nearest hit along `dir` from `at` within `max` m, ignoring the robot itself (and the floor if
 * `floor` is false). Returns the distance and the collider, or undefined.
 */
function cast(
  w: World,
  own: Set<number>,
  at: V3,
  dir: V3,
  max: number,
  floor = true,
): { toi: number; collider: Collider } | undefined {
  const hit = w.physics.castRay(
    new RAPIER.Ray(at, dir),
    max,
    true,
    undefined,
    undefined,
    undefined,
    undefined,
    (c) => {
      const body = c.parent();
      if (body && own.has(body.handle)) return false;
      return floor || c.handle !== w.floorCollider.handle;
    },
  );
  return hit ? { toi: hit.timeOfImpact, collider: hit.collider } : undefined;
}

const forward = (q: Quat) => rotate(q, { x: 1, y: 0, z: 0 });

/** Builds the update for one mount, or undefined if its device is not what the kind needs. */
function mount(w: World, spec: SensorMount, device: Fields, own: Set<number>): Mounted | undefined {
  const rot = mountQuat(spec.yaw, spec.pitch);
  const k = spec.noise;
  const rng = w.rng;
  const has = (...keys: string[]) => keys.every((key) => key in device);
  const base = { spec, device, rot };

  switch (spec.kind) {
    case "sonar": {
      if (!has("distance")) return;
      // HC-SR04: 15° cone, 2–400 cm; the nearest echo inside the cone wins.
      const rays = coneRays(15);
      return {
        ...base,
        update(w) {
          const { at, q } = mountPose(w, spec, rot);
          let best = Infinity;
          for (const r of rays) {
            const hit = cast(w, own, at, rotate(q, r), 4.5, false);
            if (hit) best = Math.min(best, hit.toi);
          }
          // Datasheet: 3 mm ranging accuracy, taken as 2 sigma.
          const cm = best * 100 + (k ? rng.normal(0.15 * k) : 0);
          device.distance = Number.isFinite(best) ? Math.max(0, cm) : 500;
        },
      };
    }
    case "tof": {
      if (!has("distance")) return;
      // VL53L0X/L1X: a 25–27° field of view, but ranging reports the strongest return, which
      // for a flat target is the one along the axis.
      return {
        ...base,
        update(w) {
          const { at, q } = mountPose(w, spec, rot);
          const hit = cast(w, own, at, forward(q), 5, true);
          const mm = hit ? hit.toi * 1000 : 9000;
          device.distance = hit && k ? mm + rng.normal(k * (1.5 + 0.01 * mm)) : mm;
        },
      };
    }
    case "ir-obstacle": {
      if (!has("distance")) return;
      return {
        ...base,
        update(w) {
          const { at, q } = mountPose(w, spec, rot);
          // Pointed down (pitch below −45°) it is a cliff sensor and sees the floor too.
          const hit = cast(w, own, at, forward(q), 0.4, spec.pitch < -45);
          device.distance = hit ? hit.toi * 100 : Infinity;
        },
      };
    }
    case "line": {
      // A QTR array (reflectance per eye, 9.525 mm apart) or a 3- or 5-channel TCRT5000
      // tracker (`setLine`, channels about 15 mm apart).
      const qtr = device.reflectance instanceof Float64Array ? device.reflectance : undefined;
      if (!qtr && typeof device.setLine !== "function") return;
      const channels = typeof device.channels === "number" ? device.channels : 3;
      const eyes = spec.eyes ?? (qtr ? 8 : channels);
      const spacing = spec.spacing ?? (qtr ? 0.009525 : 0.015);
      return {
        ...base,
        update(w) {
          const { at, q } = mountPose(w, spec, rot);
          for (let i = 0; i < eyes; i++) {
            // Sensor 1 on the robot's left (−z).
            const off = (i - (eyes - 1) / 2) * spacing;
            const p = add(at, rotate(q, { x: 0, y: 0, z: off }));
            const r = reflectance(floorColorAt(w.spec, p.x, p.z));
            if (qtr) qtr[i] = r;
            else if (typeof device.setLine === "function")
              (device.setLine as (i: number, on: boolean) => void)(i, r < 0.5);
          }
        },
      };
    }
    case "color": {
      if (!has("r", "g", "b")) return;
      return {
        ...base,
        update(w) {
          const { at, q } = mountPose(w, spec, rot);
          // Looks along its axis (mount it with pitch −90 to see the floor); the first surface
          // within 5 cm sets the colour, the floor colour is used for the floor.
          const hit = cast(w, own, at, forward(q), 0.05, true);
          let hex = "#000000";
          if (hit) {
            const p = add(at, scale(forward(q), hit.toi));
            hex =
              hit.collider.handle === w.floorCollider.handle
                ? floorColorAt(w.spec, p.x, p.z)
                : (w.colors.get(hit.collider.handle) ?? "#888888");
          }
          const m = /^#(..)(..)(..)$/.exec(hex)!;
          device.r = parseInt(m[1]!, 16);
          device.g = parseInt(m[2]!, 16);
          device.b = parseInt(m[3]!, 16);
          // The module's LED: light falls with the square of the distance (1 at 3 mm).
          device.brightness = hit ? Math.min(4, (0.003 / Math.max(0.003, hit.toi)) ** 2 * 1) : 0;
        },
      };
    }
    case "imu": {
      if (!has("accelX", "rotationX")) return;
      return {
        ...base,
        update(w, s) {
          if (!s.bias)
            s.bias = {
              accel: {
                x: rng.normal(0.005 * k),
                y: rng.normal(0.005 * k),
                z: rng.normal(0.005 * k),
              },
              gyro: { x: rng.normal(0.5 * k), y: rng.normal(0.5 * k), z: rng.normal(0.5 * k) },
            };
          const q = mul(w.chassis.rotation(), rot);
          const f = bodyToChip(specificForce(q, s.accel, w.spec.gravity));
          const om = w.chassis.angvel();
          const g = bodyToChip(toBody(q, om));
          // RMS noise over the 260 Hz bandwidth: density × √(1.57 × 260).
          const an = 400e-6 * Math.sqrt(408) * k;
          const gn = 0.005 * Math.sqrt(408) * k;
          const b = s.bias;
          device.accelX = f.x + b.accel.x + rng.normal(an);
          device.accelY = f.y + b.accel.y + rng.normal(an);
          device.accelZ = f.z + b.accel.z + rng.normal(an);
          const deg = 180 / Math.PI;
          device.rotationX = g.x * deg + b.gyro.x + rng.normal(gn);
          device.rotationY = g.y * deg + b.gyro.y + rng.normal(gn);
          device.rotationZ = g.z * deg + b.gyro.z + rng.normal(gn);
        },
      };
    }
    case "compass": {
      if (!has("fieldX", "fieldY", "fieldZ")) return;
      return {
        ...base,
        update(w) {
          const q = mul(w.chassis.rotation(), rot);
          const f = bodyToChip(earthFieldBody(q));
          device.fieldX = f.x + rng.normal(0.2 * k);
          device.fieldY = f.y + rng.normal(0.2 * k);
          device.fieldZ = f.z + rng.normal(0.2 * k);
        },
      };
    }
    case "barometer": {
      if (!has("pressure", "temperature")) return;
      return {
        ...base,
        update(w) {
          const { at } = mountPose(w, spec, rot);
          const h = (w.spec.geoOrigin?.alt ?? 0) + at.y;
          device.pressure = isaPressure(h) + rng.normal(0.013 * k);
          device.temperature = isaTemperature(h);
        },
      };
    }
    case "depth": {
      if (!has("pressure")) return;
      return {
        ...base,
        update(w) {
          const { at } = mountPose(w, spec, rot);
          const level = w.spec.water?.level ?? 0;
          const depth = Math.max(0, level - at.y);
          const surface = isaPressure((w.spec.geoOrigin?.alt ?? 0) + level);
          // The sandbox's water is fresh (forces/buoyancy.ts WATER_DENSITY).
          device.pressure =
            surface + (WATER_DENSITY * 9.80665 * depth) / 100 + rng.normal(0.02 * k);
        },
      };
    }
    case "gps": {
      if (!has("latitude", "longitude")) return;
      const origin = w.spec.geoOrigin ?? { lat: 48.85837, lon: 2.294481, alt: 35 };
      // A slowly wandering position error (first-order Gauss-Markov, 2.5 m CEP at noise 1).
      const err = { x: 0, z: 0 };
      return {
        ...base,
        update(w) {
          const { at } = mountPose(w, spec, rot);
          const a = 0.998;
          const sd = 2.1 * k * Math.sqrt(1 - a * a);
          err.x = a * err.x + rng.normal(sd);
          err.z = a * err.z + rng.normal(sd);
          const g = geoOf(origin, at.x + err.x, at.z + err.z, at.y);
          const v = w.chassis.linvel();
          const cs = courseAndSpeed(v.x, v.z);
          device.latitude = g.lat;
          device.longitude = g.lon;
          device.altitude = g.alt;
          device.speed = cs.speed;
          if (cs.speed > 0.5) device.course = cs.course;
        },
      };
    }
    case "encoder": {
      if (!has("angle", "ppr")) return;
      // Any revolute joint: a wheel, or a free shaft such as a pendulum pivot.
      const wheel =
        (spec.wheel !== undefined ? w.shafts.get(spec.wheel) : undefined) ??
        w.wheels.find((x) => x.id === spec.wheel) ??
        w.wheels[0];
      if (!wheel) return;
      let angle = 0;
      return {
        ...base,
        update(w) {
          angle += w.wheelSpeed(wheel) * STEP_S;
          device.angle = angle;
        },
      };
    }
    case "bumper": {
      if (!has("pressed")) return;
      const [sx, sy, sz] = spec.size ?? [0.01, 0.02, 0.04];
      const shape = new RAPIER.Cuboid(sx / 2, sy / 2, sz / 2);
      return {
        ...base,
        update(w) {
          const { at, q } = mountPose(w, spec, rot);
          let touch = false;
          w.physics.intersectionsWithShape(at, q, shape, (c) => {
            const body = c.parent();
            if (c.handle === w.floorCollider.handle || (body && own.has(body.handle))) return true;
            touch = true;
            return false;
          });
          device.pressed = touch;
        },
      };
    }
    case "load-cell": {
      if (!has("load")) return;
      // Weight of whatever rests on a box above the mount: contact impulse / dt / g.
      const [sx, sy, sz] = spec.size ?? [0.08, 0.01, 0.08];
      const shape = new RAPIER.Cuboid(sx / 2, sy / 2, sz / 2);
      return {
        ...base,
        update(w) {
          const { at, q } = mountPose(w, spec, rot);
          let kg = 0;
          w.physics.intersectionsWithShape(add(at, { x: 0, y: sy, z: 0 }), q, shape, (c) => {
            const body = c.parent();
            if (body && body.isDynamic() && !own.has(body.handle)) kg += body.mass();
            return true;
          });
          device.load = kg;
        },
      };
    }
    case "power": {
      if (!has("busVoltage", "current")) return;
      return {
        ...base,
        update(w) {
          const amps =
            w.wheels.reduce((sum, x) => sum + Math.abs(x.current), 0) +
            w.tracks.reduce((sum, x) => sum + Math.abs(x.state.current), 0);
          device.current = amps;
          device.busVoltage = w.battery ? w.battery.voltage(amps) : 7.4;
        },
      };
    }
    case "lidar": {
      if (!("range" in device)) return;
      // The lidar asks for a bearing; the bridge casts that ray at the current pose.
      device.range = (deg: number) => {
        const { at, q } = mountPose(w, spec, rot);
        // RPLIDAR angles run clockwise seen from above, i.e. towards +z from +x.
        const a = (deg * Math.PI) / 180;
        const dir = rotate(q, { x: Math.cos(a), y: 0, z: Math.sin(a) });
        const hit = cast(w, own, at, dir, 12, false);
        return hit ? hit.toi : Infinity;
      };
      return { ...base, update() {} };
    }
    case "touch-panel": {
      if (!has("x", "y", "touched")) return;
      // The panel lies on top of `body` (default the root): x along the body's +x, y along its
      // −z, both 0–1 across `size`. Whatever presses on it from outside the robot (a ball) is
      // the touch; with several, the first contact found wins.
      const panel = spec.body !== undefined ? w.bodies.get(spec.body) : w.chassis;
      if (!panel) return;
      const [sx, , sz] = spec.size ?? [0.2, 0.004, 0.2];
      const [px, , pz] = spec.position;
      return {
        ...base,
        update(w) {
          let touch: V3 | undefined;
          for (let i = 0; i < panel.numColliders() && !touch; i++)
            w.physics.contactPairsWith(panel.collider(i), (other) => {
              const body = other.parent();
              if (touch || other.isSensor() || !body?.isDynamic() || own.has(body.handle)) return;
              touch = body.translation();
            });
          device.touched = touch !== undefined;
          if (!touch) return;
          const t = panel.translation();
          const local = toBody(panel.rotation(), {
            x: touch.x - t.x,
            y: touch.y - t.y,
            z: touch.z - t.z,
          });
          device.x = Math.min(1, Math.max(0, 0.5 + (local.x - px) / sx));
          device.y = Math.min(1, Math.max(0, 0.5 - (local.z - pz) / sz));
        },
      };
    }
    case "rfid": {
      // An RC522 facing down: a floor tag is on its antenna while the reader is within the
      // tag's radius and less than 5 cm above the floor. The first such tag in the list wins.
      // sim-core's Mfrc522 always has an own `card` (the model sets it when attached).
      if (!("card" in device)) return;
      let current: string | undefined;
      return {
        ...base,
        update(w) {
          const { at } = mountPose(w, spec, rot);
          const h = at.y - w.floorHeight(at.x, at.z);
          const tag =
            h < 0.05
              ? w.spec.tags.find(
                  (t) => Math.hypot(at.x - t.position[0], at.z - t.position[1]) <= t.radius,
                )
              : undefined;
          const uid = tag?.uid.toUpperCase();
          if (uid === current) return;
          current = uid;
          device.card = uid ? new MifareClassic1k(parseUid(uid)!) : undefined;
        },
      };
    }
    case "emg": {
      if (!has("activation")) return;
      // The electrodes read the wearer's muscle (forces/humanArm.ts) that the mount names.
      return {
        ...base,
        update(w) {
          device.activation = w.muscles.get(spec.muscle ?? "")?.activation ?? 0;
        },
      };
    }
    case "fsr": {
      if (!has("force")) return;
      // The pad: the contact force between its body's colliders and anything outside the robot,
      // the normal impulse Rapier's solver applied last step over the step time.
      const body = (spec.body && w.bodies.get(spec.body)) || w.chassis;
      return {
        ...base,
        update(w) {
          let f = 0;
          for (let i = 0; i < body.numColliders(); i++) {
            const mine = body.collider(i);
            w.physics.contactPairsWith(mine, (other) => {
              const ob = other.parent();
              if (other.isSensor() || other.handle === w.floorCollider.handle) return;
              if (ob && own.has(ob.handle)) return;
              w.physics.contactPair(mine, other, (m) => {
                for (let k = 0; k < m.numContacts(); k++) f += m.contactImpulse(k) / STEP_S;
              });
            });
          }
          device.force = f;
        },
      };
    }
    case "wind": {
      if (!has("speed", "direction")) return;
      return {
        ...base,
        update(w) {
          const wind = w.spec.wind?.velocity ?? [0, 0, 0];
          const v = w.chassis.linvel();
          // Apparent wind = true wind − robot velocity.
          const ax = wind[0] - v.x;
          const az = wind[2] - v.z;
          const body = toBody(mul(w.chassis.rotation(), rot), { x: ax, y: 0, z: az });
          device.speed = Math.hypot(body.x, body.z) * 3.6;
          // The vane points where the wind comes from, clockwise from the bow.
          device.direction = ((Math.atan2(-body.z, -body.x) * 180) / Math.PI + 360) % 360;
        },
      };
    }
  }
}

/** Mounts whose devices update every step; the others every SLOW_MS. */
const SLOW = new Set<SensorMount["kind"]>([
  "gps",
  "barometer",
  "color",
  "depth",
  "wind",
  "power",
  "rfid",
]);

/**
 * The sensor bridge as a world plugin. `deviceOf(part)` finds the device model attached for a
 * part (sim-core's partDevice in the worker, a map in tests). Mounts whose part is missing or
 * whose device has none of the fields their kind needs are skipped.
 */
export function sensorPlugin(deviceOf: (part: string) => object | undefined): WorldPlugin {
  let mounts: Mounted[] = [];
  const state: State = { prevVel: undefined, accel: { x: 0, y: 0, z: 0 }, bias: undefined };
  return {
    name: "sensors",
    setup(w) {
      const own = ownBodies(w);
      mounts = w.robotSpec.sensors.flatMap((spec) => {
        const device = deviceOf(spec.part);
        const m = device && mount(w, spec, device as Fields, own);
        return m ? [m] : [];
      });
    },
    afterStep(w) {
      const v = w.chassis.linvel();
      const p = state.prevVel ?? v;
      state.accel = { x: (v.x - p.x) / STEP_S, y: (v.y - p.y) / STEP_S, z: (v.z - p.z) / STEP_S };
      state.prevVel = { x: v.x, y: v.y, z: v.z };
      for (const m of mounts)
        if (!SLOW.has(m.spec.kind) || w.steps % SLOW_MS === 0) m.update(w, state);
    },
  };
}

/** The sensor bridge for the robot worker: devices come from the running board's models. */
export const sensorBridge: BridgeFactory = (engine: Engine) => [
  sensorPlugin((part) => partDevice(engine.models, part)),
];
