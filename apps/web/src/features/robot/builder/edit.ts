import {
  MECH_PARTS,
  ROBOT_SPEC_VERSION,
  performance,
  placeParts,
  robotSpec,
  type CircuitLink,
  type JointSpec,
  type MechPart,
  type PartInstance,
  type Performance,
  type RobotSpec,
  type SensorMount,
  type SnapPoint,
} from "@iotsprout/robot";

/*
 * The Robot Builder's edits (T15.8) as pure functions on a RobotSpec, so the UI only calls
 * them and every rule is unit-tested. Each returns a new spec that passes robotSpec, or throws
 * an Error whose message the builder shows. Frames as in packages/robot: +x forward, +y up,
 * +z right; lengths in metres, angles in degrees.
 */

type Vec3 = [number, number, number];

/** An empty robot: one root body with nothing on it. */
export function emptyRobot(name = "My robot"): RobotSpec {
  return robotSpec.parse({ version: ROBOT_SPEC_VERSION, name, bodies: [{ id: "chassis" }] });
}

const parse = (r: unknown): RobotSpec => robotSpec.parse(r);

/** A fresh id from `prefix`: "motor1", "motor2"... unused by any body, part or joint. */
export function freshId(r: RobotSpec, prefix: string): string {
  const taken = new Set([
    ...r.bodies.map((b) => b.id),
    ...r.bodies.flatMap((b) => b.parts.map((p) => p.id)),
    ...r.joints.map((j) => j.id),
  ]);
  for (let i = 1; ; i++) if (!taken.has(`${prefix}${i}`)) return `${prefix}${i}`;
}

const prefixOf = (def: MechPart) =>
  ({ chassis: "plate", wheel: "wheel", motor: "motor", servo: "servo", power: "pack" })[
    def.category as string
  ] ?? def.id.split("-")[0]!;

/** A part on the robot: which body it is on and its instance. */
export function findPart(r: RobotSpec, id: string) {
  for (const b of r.bodies) {
    const p = b.parts.find((x) => x.id === id);
    if (p) return { body: b, part: p };
  }
  return undefined;
}

/** Snap points of a placed part with their free/used state, for the builder's markers. */
export function snapsOf(r: RobotSpec, partId: string): (SnapPoint & { used: boolean })[] {
  const hit = findPart(r, partId);
  if (!hit) return [];
  const used = new Set(
    r.bodies
      .flatMap((b) => b.parts)
      .filter((p) => p.mount?.to === partId)
      .map((p) => p.mount!.onto),
  );
  return MECH_PARTS[hit.part.part]!.snaps.map((s) => ({ ...s, used: used.has(s.id) }));
}

/** World-frame (robot-frame) position of a snap point on a placed part. */
export function snapPosition(r: RobotSpec, partId: string, snapId: string): Vec3 | undefined {
  const placed = placeParts(r).find((p) => p.instance.id === partId);
  const s = placed?.def.snaps.find((x) => x.id === snapId);
  if (!placed || !s) return undefined;
  const [x, y, z, w] = placed.rot;
  // Rotate the snap point by the part's quaternion.
  const [vx, vy, vz] = s.at;
  const tx = 2 * (y * vz - z * vy),
    ty = 2 * (z * vx - x * vz),
    tz = 2 * (x * vy - y * vx);
  return [
    placed.at[0] + vx + w * tx + (y * tz - z * ty),
    placed.at[1] + vy + w * ty + (z * tx - x * tz),
    placed.at[2] + vz + w * tz + (x * ty - y * tx),
  ];
}

/**
 * Which of a new part's snap points fits a target snap kind: the same kind first ("axle" on
 * "axle"), then a plain "mount", then its first snap.
 */
export function matchingSnap(def: MechPart, kind: SnapPoint["kind"]): SnapPoint | undefined {
  return (
    def.snaps.find((s) => s.kind === kind) ??
    def.snaps.find((s) => s.kind === "mount") ??
    def.snaps[0]
  );
}

export interface AddPart {
  /** Catalog id. */
  part: string;
  /** Snap it onto this part's snap point; without it the part sits free at `at` on the root. */
  onto?: { part: string; snap: string };
  at?: Vec3;
}

/**
 * Adds a catalog part. Snapped onto another part, it goes on that part's body with its
 * matching snap point on the target's (normals facing). A wheel snapped onto a motor's
 * shaft gets its own body and a revolute joint driven by that motor, so it turns.
 */
export function addPart(r: RobotSpec, add: AddPart): { robot: RobotSpec; id: string } {
  const def = MECH_PARTS[add.part];
  if (!def) throw new Error(`Unknown part "${add.part}"`);
  const id = freshId(r, prefixOf(def));
  if (!add.onto) {
    const bodies = r.bodies.map((b, i) =>
      i === 0
        ? {
            ...b,
            parts: [
              ...b.parts,
              { id, part: def.id, at: add.at ?? [0, 0, 0], rot: [0, 0, 0] as Vec3 },
            ],
          }
        : b,
    );
    return { robot: parse({ ...r, bodies }), id };
  }
  const target = findPart(r, add.onto.part);
  if (!target) throw new Error(`There is no part "${add.onto.part}"`);
  const onto = MECH_PARTS[target.part.part]!.snaps.find((s) => s.id === add.onto!.snap);
  if (!onto) throw new Error(`"${target.part.part}" has no snap point "${add.onto.snap}"`);
  const mine = matchingSnap(def, onto.kind);
  if (!mine) throw new Error(`"${def.name}" has no snap points`);
  const instance: PartInstance = {
    id,
    part: def.id,
    at: [0, 0, 0],
    rot: [0, 0, 0],
    mount: { to: target.part.id, onto: onto.id, snap: mine.id },
  };
  const motor = MECH_PARTS[target.part.part]!;
  const wheelOnShaft =
    def.wheel &&
    def.wheel.kind !== "caster" &&
    onto.kind === "shaft" &&
    (motor.motor || motor.servo || motor.stepper);
  if (!wheelOnShaft) {
    const bodies = r.bodies.map((b) =>
      b.id === target.body.id ? { ...b, parts: [...b.parts, instance] } : b,
    );
    return { robot: parse({ ...r, bodies }), id };
  }
  // Place it as mounted to find where it sits, then give it a body of its own at that point.
  const probe = parse({
    ...r,
    bodies: r.bodies.map((b) =>
      b.id === target.body.id ? { ...b, parts: [...b.parts, instance] } : b,
    ),
  });
  const placed = placeParts(probe).find((p) => p.instance.id === id)!;
  const anchor = snapPosition(r, target.part.id, onto.id)!;
  const bodyId = freshId(r, "wheelBody");
  const body = {
    id: bodyId,
    at: placed.at,
    parts: [{ id, part: def.id, at: [0, 0, 0] as Vec3, rot: rotOf(placed.rot) }],
    custom: [],
  };
  const joint: JointSpec = {
    id: freshId({ ...r, bodies: [...r.bodies, body] } as RobotSpec, "axle"),
    type: "revolute",
    parent: target.body.id,
    child: bodyId,
    anchor,
    // The joint turns about the shaft; forward drive turns the wheel so the robot moves +x.
    axis: [0, 0, -1],
    drive: { motor: target.part.id },
  };
  return { robot: parse({ ...r, bodies: [...r.bodies, body], joints: [...r.joints, joint] }), id };
}

/** Euler XYZ degrees of a quaternion (three.js order), for a part placed by its mount. */
function rotOf([x, y, z, w]: [number, number, number, number]): Vec3 {
  const d = 180 / Math.PI;
  const m11 = 1 - 2 * (y * y + z * z),
    m12 = 2 * (x * y - z * w),
    m13 = 2 * (x * z + y * w);
  const m22 = 1 - 2 * (x * x + z * z),
    m23 = 2 * (y * z - x * w),
    m32 = 2 * (y * z + x * w),
    m33 = 1 - 2 * (x * x + y * y);
  const ry = Math.asin(Math.max(-1, Math.min(1, m13)));
  const round = (v: number) => Math.round(v * 1e6) / 1e6;
  if (Math.abs(m13) < 0.9999999)
    return [round(Math.atan2(-m23, m33) * d), round(ry * d), round(Math.atan2(-m12, m11) * d)];
  return [round(Math.atan2(m32, m22) * d), round(ry * d), 0];
}

function updatePart(r: RobotSpec, id: string, fn: (p: PartInstance) => PartInstance): RobotSpec {
  if (!findPart(r, id)) throw new Error(`There is no part "${id}"`);
  return parse({
    ...r,
    bodies: r.bodies.map((b) => ({ ...b, parts: b.parts.map((p) => (p.id === id ? fn(p) : p)) })),
  });
}

/** Moves a free part to `at` on its body. A snapped part stays snapped (its at is ignored). */
export const movePart = (r: RobotSpec, id: string, at: Vec3) =>
  updatePart(r, id, (p) => ({ ...p, at }));

/** Turns a part by `deg` about an axis (its own rotation; for a snapped part, the twist). */
export const rotatePart = (r: RobotSpec, id: string, axis: 0 | 1 | 2, deg: number) =>
  updatePart(r, id, (p) => {
    const rot = [...p.rot] as Vec3;
    rot[axis] = ((((rot[axis] + deg) % 360) + 540) % 360) - 180;
    return { ...p, rot };
  });

/** Links a part to a circuit part (motor to its driver channel, sensor to its module). */
export const linkPart = (r: RobotSpec, id: string, link: CircuitLink | undefined) =>
  updatePart(r, id, (p) => ({ ...p, link }));

/**
 * Removes a part, every part snapped onto it, joints whose motor it was, and a body left
 * empty by it (with its joint). A sensor mount on the part goes too.
 */
export function removePart(r: RobotSpec, id: string): RobotSpec {
  const root = r.bodies[0]!.id;
  const gone = new Set([id]);
  const goneBodies = new Set<string>();
  // Parts snapped onto removed parts go; a joint driven by a removed motor takes its child
  // body (the wheel) and everything on it.
  for (let grew = true; grew;) {
    grew = false;
    for (const j of r.joints)
      if (j.drive?.motor && gone.has(j.drive.motor) && !goneBodies.has(j.child)) {
        goneBodies.add(j.child);
        grew = true;
      }
    for (const b of r.bodies)
      for (const p of b.parts)
        if (!gone.has(p.id) && ((p.mount && gone.has(p.mount.to)) || goneBodies.has(b.id))) {
          gone.add(p.id);
          grew = true;
        }
  }
  let bodies = r.bodies.map((b) => ({ ...b, parts: b.parts.filter((p) => !gone.has(p.id)) }));
  for (const b of bodies)
    if (b.id !== root && !b.parts.length && !b.custom.length) goneBodies.add(b.id);
  bodies = bodies.filter((b) => !goneBodies.has(b.id));
  const joints = r.joints.filter(
    (j) => !goneBodies.has(j.child) && !goneBodies.has(j.parent) && !gone.has(j.drive?.motor ?? ""),
  );
  const links = new Set(
    r.bodies
      .flatMap((b) => b.parts)
      .filter((p) => gone.has(p.id))
      .map((p) => p.link?.sensor),
  );
  const sensors = r.sensors.filter((s) => !links.has(s.part));
  const battery = r.battery?.part && gone.has(r.battery.part) ? undefined : r.battery;
  return parse({ ...r, bodies, joints, sensors, battery });
}

/** The sensor kind the world feeds a circuit part type with (sensor bridge, T15.3). */
export const SENSOR_KINDS: Record<string, SensorMount["kind"]> = {
  "hc-sr04": "sonar",
  "line-sensor": "line",
  "line-sensor-5": "line",
  mfrc522: "rfid",
  "qtr-8": "line",
  "ir-obstacle": "ir-obstacle",
  vl53l0x: "tof",
  vl53l1x: "tof",
  tcs34725: "color",
  mpu6050: "imu",
  qmc5883l: "compass",
  hmc5883l: "compass",
  ms5837: "depth",
  "limit-switch": "bumper",
  "wheel-encoder": "encoder",
  "rplidar-a1": "lidar",
};

/**
 * Links a sensor part on the robot to a circuit part and mounts it for the sensor bridge: at
 * its lens snap point (or its origin), facing forward; line and colour sensors look down.
 */
export function linkSensor(
  r: RobotSpec,
  partId: string,
  circuit: { id: string; type: string } | undefined,
): RobotSpec {
  const hit = findPart(r, partId);
  if (!hit) throw new Error(`There is no part "${partId}"`);
  const old = hit.part.link?.sensor;
  let next = linkPart(r, partId, circuit ? { sensor: circuit.id } : undefined);
  const sensors = next.sensors.filter((s) => s.part !== old && s.part !== circuit?.id);
  if (!circuit) return parse({ ...next, sensors });
  const kind = SENSOR_KINDS[circuit.type];
  if (!kind) throw new Error(`A ${circuit.type} is not a sensor the sandbox can feed`);
  const def = MECH_PARTS[hit.part.part]!;
  const lens = def.snaps.find((x) => x.kind === "sensor");
  const at =
    (lens && snapPosition(next, partId, lens.id)) ??
    placeParts(next).find((p) => p.instance.id === partId)!.at;
  const down = kind === "line" || kind === "color";
  next = parse({
    ...next,
    sensors: [...sensors, { part: circuit.id, kind, position: at, pitch: down ? -90 : 0 }],
  });
  return next;
}

/** Changes a joint: its type, axis and limits. */
export function setJoint(
  r: RobotSpec,
  id: string,
  patch: Partial<Pick<JointSpec, "type" | "axis" | "limits">>,
): RobotSpec {
  if (!r.joints.some((j) => j.id === id)) throw new Error(`There is no joint "${id}"`);
  return parse({ ...r, joints: r.joints.map((j) => (j.id === id ? { ...j, ...patch } : j)) });
}

/** The pack that feeds the motors: the first battery part, if the robot has none chosen. */
export function withBattery(r: RobotSpec): RobotSpec {
  if (r.battery) return r;
  const pack = r.bodies.flatMap((b) => b.parts).find((p) => MECH_PARTS[p.part]?.battery);
  return pack ? parse({ ...r, battery: { part: pack.id } }) : r;
}

/**
 * The world input a driven joint listens to, from its motor part's circuit link: an H-bridge
 * channel ("l298n1:A"), a PCA9685 output ("pca1:3"), or the actuator part itself ("servo1").
 * Joints without a linked motor keep their own id (scripted inputs and tests).
 */
export function wireInputs(r: RobotSpec): RobotSpec {
  const joints = r.joints.map((j) => {
    const motor = j.drive?.motor ? findPart(r, j.drive.motor)?.part : undefined;
    const l = motor?.link;
    if (!j.drive || !l) return j;
    const input = l.driver
      ? l.channel !== undefined
        ? `${l.driver}:${l.channel}`
        : l.driver
      : l.motor;
    return input ? { ...j, drive: { ...j.drive, input } } : j;
  });
  return parse({ ...r, joints });
}

/** What the spec panel shows. */
export interface Stats extends Performance {
  /** Thrust-to-weight below 2 on a robot with rotors or thrusters. */
  lowThrust: boolean;
}

export function stats(r: RobotSpec): Stats {
  const p = performance(r);
  return { ...p, lowThrust: p.maxThrust > 0 && p.thrustToWeight < 2 };
}
