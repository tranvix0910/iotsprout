import type {
  Collider,
  ColliderDesc,
  RevoluteImpulseJoint,
  RigidBody,
  World as RapierWorld,
} from "@dimforge/rapier3d-compat";
import { Battery } from "./forces/battery";
import { dcMotorConstants, dcMotorDrive, dcMotor, type DcMotorConstants } from "./forces/dcMotor";
import { FNV_OFFSET, fnv1a } from "./hash";
import { dot, relative, rotate, yaw, type Quat, type V3 } from "./math";
import { RAPIER } from "./rapier";
import { Rng } from "./rng";
import { robotSpec, type RobotSpec, type RobotSpecInput } from "./robotSpec";
import { worldSpec, type WorldSpec, type WorldSpecInput } from "./worldSpec";

/** The fixed physics step, seconds. Firmware and physics advance together in 1 ms steps. */
export const STEP_S = 0.001;
/** Floats per body in a pose buffer: position x, y, z then quaternion x, y, z, w. */
export const POSE_STRIDE = 7;

/** A body whose pose is streamed to the page, in pose-buffer order. */
export interface BodyInfo {
  id: string;
  kind: "chassis" | "wheel" | "caster" | "movable" | "scripted";
}

/**
 * Something that adds behaviour to a world: a force model, an actuator bridge (firmware output
 * to world input), a sensor bridge (world state to firmware input). Hooks run in the order the
 * plugins were added, every 1 ms step:
 *
 *   beforeStep (apply forces, set joint motors) → Rapier step → afterStep (read sensors)
 *
 * Plugins must take all randomness from `world.rng` and must not read wall-clock time, so runs
 * stay deterministic.
 */
export interface WorldPlugin {
  readonly name: string;
  setup?(world: World): void;
  beforeStep?(world: World): void;
  afterStep?(world: World): void;
}

/** One recorded input change: at `step`, input `id` became `value`. */
export interface InputEvent {
  step: number;
  id: string;
  value: number;
}

export interface Wheel {
  id: string;
  body: RigidBody;
  joint: RevoluteImpulseJoint;
  /** Joint axis in the chassis frame; positive speed about it drives the robot forward. */
  axis: V3;
  motor?: { actuator: string; constants: DcMotorConstants };
  /** Last motor current, A. */
  current: number;
}

export interface WorldOptions {
  /** Seeds world.rng (sensor noise, gusts, generated sandboxes). Default 1. */
  seed?: number;
  plugins?: WorldPlugin[];
}

const WHEEL_AXIS: V3 = { x: 0, y: 0, z: -1 };
/** Quarter turn about x: Rapier cylinders run along y; wheels run along z. */
const CYLINDER_TO_Z: Quat = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };

/**
 * A physics sandbox with one robot in it, built from a RobotSpec and a WorldSpec. Call
 * initPhysics() once before creating one. Not thread-safe; one World per worker or test.
 */
export class World {
  readonly spec: WorldSpec;
  readonly robotSpec: RobotSpec;
  readonly physics: RapierWorld;
  readonly rng: Rng;
  readonly chassis: RigidBody;
  readonly wheels: Wheel[] = [];
  readonly battery: Battery | undefined;
  /** Bodies by id: "chassis", wheel and caster ids, movable and scripted object ids. */
  readonly bodies = new Map<string, RigidBody>();
  /** Bodies in pose-buffer order. */
  readonly streamed: BodyInfo[] = [];
  /** Steps taken so far; time is steps × STEP_S. */
  steps = 0;
  /** Every input change so far, for replay. */
  readonly recording: InputEvent[] = [];
  private readonly inputs = new Map<string, number>();
  private readonly plugins: WorldPlugin[] = [];
  private readonly streamedBodies: RigidBody[] = [];
  private readonly scriptedPaths: { body: RigidBody; path: Path; y: number }[] = [];
  private hash_ = FNV_OFFSET;
  private readonly hashBuf = new Float32Array(POSE_STRIDE);

  constructor(robot: RobotSpecInput, world: WorldSpecInput, options: WorldOptions = {}) {
    this.robotSpec = robotSpec.parse(robot);
    this.spec = worldSpec.parse(world);
    this.rng = new Rng(options.seed ?? 1);
    const g = this.spec.gravity;
    this.physics = new RAPIER.World({ x: 0, y: -g, z: 0 });
    this.physics.timestep = STEP_S;
    this.buildWorld();
    this.chassis = this.buildRobot();
    if (this.robotSpec.battery) this.battery = new Battery(this.robotSpec.battery);
    this.addPlugin(motorPlugin);
    for (const p of options.plugins ?? []) this.addPlugin(p);
  }

  get timeS(): number {
    return this.steps * STEP_S;
  }

  get timeMs(): number {
    return this.steps;
  }

  /** Hash of the chassis pose after every step so far: equal hashes mean equal trajectories. */
  get trajectoryHash(): number {
    return this.hash_;
  }

  addPlugin(p: WorldPlugin): void {
    this.plugins.push(p);
    p.setup?.(this);
  }

  /** An actuator command (motor duty −1…1, servo pulse µs, stepper position in steps). */
  setInput(id: string, value: number): void {
    if (!Number.isFinite(value) || this.inputs.get(id) === value) return;
    this.inputs.set(id, value);
    this.recording.push({ step: this.steps, id, value });
  }

  input(id: string, fallback = 0): number {
    return this.inputs.get(id) ?? fallback;
  }

  /** Advances the world by one fixed 1 ms step. */
  step(): void {
    for (const p of this.plugins) p.beforeStep?.(this);
    for (const s of this.scriptedPaths) {
      const [x, z] = s.path.at((this.steps + 1) * STEP_S);
      s.body.setNextKinematicTranslation({ x, y: s.y, z });
    }
    this.physics.step();
    this.steps++;
    for (const p of this.plugins) p.afterStep?.(this);
    writePose(this.chassis, this.hashBuf, 0);
    this.hash_ = fnv1a(this.hash_, new Uint32Array(this.hashBuf.buffer));
  }

  /** Runs whole steps for `ms` milliseconds. */
  run(ms: number): void {
    for (let i = 0; i < ms; i++) this.step();
  }

  /**
   * Poses of the streamed bodies (see `streamed`), POSE_STRIDE floats each. Pass a buffer to
   * reuse it; the default allocates a fresh one, ready to transfer with postMessage.
   */
  poses(out = new Float32Array(this.streamedBodies.length * POSE_STRIDE)): Float32Array {
    this.streamedBodies.forEach((b, i) => writePose(b, out, i * POSE_STRIDE));
    return out;
  }

  /** Shaft speed of a wheel relative to the chassis, rad/s, positive forward. */
  wheelSpeed(w: Wheel): number {
    const a = w.body.angvel(),
      c = this.chassis.angvel();
    const axis = rotate(this.chassis.rotation(), w.axis);
    return dot({ x: a.x - c.x, y: a.y - c.y, z: a.z - c.z }, axis);
  }

  /** Releases the WASM memory. */
  free(): void {
    this.physics.free();
  }

  private collider(desc: ColliderDesc, body?: RigidBody): Collider {
    return this.physics.createCollider(desc, body);
  }

  private fixed(desc: ColliderDesc, at: V3, rot: Quat = yaw(0)): Collider {
    return this.collider(desc.setTranslation(at.x, at.y, at.z).setRotation(rot));
  }

  /** The floor collider (spawn height; sensors that ignore the floor). */
  floorCollider!: Collider;
  /** Colour of each wall, obstacle, movable and scripted collider by handle, for sensors. */
  readonly colors = new Map<number, string>();

  /** Height of the floor under a point (0 on a flat floor). */
  floorHeight(x: number, z: number): number {
    const hit = this.floorCollider.castRay(
      new RAPIER.Ray({ x, y: 1000, z }, { x: 0, y: -1, z: 0 }),
      2000,
      true,
    );
    return hit < 0 ? 0 : 1000 - hit;
  }

  private buildWorld(): void {
    const { floor } = this.spec;
    if (floor.kind === "flat") {
      const [sx, sz] = floor.size;
      this.floorCollider = this.fixed(
        RAPIER.ColliderDesc.cuboid(sx / 2, 0.05, sz / 2).setFriction(floor.friction),
        {
          x: 0,
          y: -0.05,
          z: 0,
        },
      );
    } else {
      // Rapier wants (rows-1)×(cols-1) cells and the heights column-major.
      const { rows, cols, heights, size } = floor;
      const colMajor = new Float32Array(rows * cols);
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) colMajor[c * rows + r] = heights[r * cols + c]!;
      this.floorCollider = this.fixed(
        RAPIER.ColliderDesc.heightfield(rows - 1, cols - 1, colMajor, {
          x: size[0],
          y: 1,
          z: size[1],
        }).setFriction(floor.friction),
        { x: 0, y: 0, z: 0 },
      );
    }
    for (const w of this.spec.walls) {
      const dx = w.to[0] - w.from[0],
        dz = w.to[1] - w.from[1];
      const len = Math.hypot(dx, dz);
      const c = this.fixed(
        RAPIER.ColliderDesc.cuboid(len / 2 + w.thickness / 2, w.height / 2, w.thickness / 2),
        { x: (w.from[0] + w.to[0]) / 2, y: w.height / 2, z: (w.from[1] + w.to[1]) / 2 },
        yaw((Math.atan2(-dz, dx) * 180) / Math.PI),
      );
      this.colors.set(c.handle, w.color);
    }
    for (const o of this.spec.obstacles) {
      const [x, y, z] = o.position;
      const c = this.fixed(shapeDesc(o).setFriction(o.friction), { x, y, z }, yaw(o.heading));
      this.colors.set(c.handle, o.color);
    }
    this.spec.movables.forEach((m, i) => {
      const [x, y, z] = m.position;
      const body = this.physics.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(yaw(m.heading)),
      );
      const c = this.collider(shapeDesc(m).setFriction(m.friction).setMass(m.mass), body);
      this.colors.set(c.handle, m.color);
      this.stream(m.id ?? `movable${i}`, "movable", body);
    });
    for (const s of this.spec.scripted) {
      const path = new Path(s.path, s.speed, s.loop);
      const [x, z] = path.at(0);
      const body = this.physics.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, s.y, z),
      );
      this.colors.set(this.collider(shapeDesc(s), body).handle, s.color);
      this.scriptedPaths.push({ body, path, y: s.y });
      this.stream(s.id, "scripted", body);
    }
  }

  private buildRobot(): RigidBody {
    const r = this.robotSpec;
    const [sx, sy, sz] = r.chassis.size;
    // Lift the chassis so the lowest wheel or caster touches the floor.
    const lowest = Math.min(
      -sy / 2,
      ...r.wheels.map((w) => w.position[1] - w.radius),
      ...r.casters.map((c) => c.position[1] - c.radius),
    );
    const rot = yaw(this.spec.spawn.heading);
    const [px, pz] = this.spec.spawn.position;
    const origin = { x: px, y: this.floorHeight(px, pz) - lowest, z: pz };
    const at = (v: readonly [number, number, number]) => {
      const p = rotate(rot, { x: v[0], y: v[1], z: v[2] });
      return { x: origin.x + p.x, y: origin.y + p.y, z: origin.z + p.z };
    };
    const dyn = (p: V3) =>
      this.physics.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y, p.z)
          .setRotation(rot)
          .setCanSleep(false),
      );

    const chassis = dyn(origin);
    this.collider(
      RAPIER.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2).setMass(r.chassis.mass),
      chassis,
    );
    this.stream("chassis", "chassis", chassis);

    for (const w of r.wheels) {
      const body = dyn(at(w.position));
      this.collider(
        RAPIER.ColliderDesc.cylinder(w.width / 2, w.radius)
          .setRotation(CYLINDER_TO_Z)
          .setMass(w.mass)
          .setFriction(w.friction),
        body,
      );
      const [x, y, z] = w.position;
      const joint = this.physics.createImpulseJoint(
        RAPIER.JointData.revolute({ x, y, z }, { x: 0, y: 0, z: 0 }, WHEEL_AXIS),
        chassis,
        body,
        true,
      ) as RevoluteImpulseJoint;
      joint.setContactsEnabled(false);
      joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
      const motor = w.motor && {
        actuator: w.motor.actuator,
        constants: dcMotorConstants(w.motor.params),
      };
      // An unpowered wheel spins freely; a motor wheel starts braked (duty 0).
      this.wheels.push({ id: w.id, body, joint, axis: WHEEL_AXIS, motor, current: 0 });
      this.stream(w.id, "wheel", body);
    }

    for (const c of r.casters) {
      // A ball caster rolls freely in any direction: a frictionless ball fixed to the chassis.
      const [x, y, z] = c.position;
      this.collider(
        RAPIER.ColliderDesc.ball(c.radius)
          .setTranslation(x, y, z)
          .setFriction(0)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setMass(0.005),
        chassis,
      );
    }
    return chassis;
  }

  private stream(id: string, kind: BodyInfo["kind"], body: RigidBody): void {
    if (this.bodies.has(id)) throw new Error(`Duplicate body id "${id}"`);
    this.bodies.set(id, body);
    this.streamed.push({ id, kind });
    this.streamedBodies.push(body);
  }
}

/** The dcMotor force model on every motorised wheel, fed by the battery when there is one. */
const motorPlugin: WorldPlugin = {
  name: "dcMotor",
  beforeStep(w) {
    const supply = w.battery?.voltage();
    let total = 0;
    for (const wheel of w.wheels) {
      const m = wheel.motor;
      if (!m) continue;
      const duty = Math.max(-1, Math.min(1, w.input(m.actuator)));
      const volts = duty * (supply ?? m.constants.ratedVolts);
      const drive = dcMotorDrive(m.constants, volts);
      wheel.joint.configureMotorVelocity(drive.target, drive.damping);
      wheel.current = dcMotor(m.constants, volts, w.wheelSpeed(wheel)).current;
      total += Math.abs(wheel.current);
    }
    w.battery?.drain(total, STEP_S);
  },
};

function shapeDesc(
  s:
    | { shape: "box"; size: [number, number, number] }
    | { shape: "cylinder"; radius: number; height: number }
    | { shape: "sphere"; radius: number },
): ColliderDesc {
  if (s.shape === "box")
    return RAPIER.ColliderDesc.cuboid(s.size[0] / 2, s.size[1] / 2, s.size[2] / 2);
  if (s.shape === "cylinder") return RAPIER.ColliderDesc.cylinder(s.height / 2, s.radius);
  return RAPIER.ColliderDesc.ball(s.radius);
}

function writePose(b: RigidBody, out: Float32Array, i: number): void {
  const t = b.translation(),
    q = b.rotation();
  out[i] = t.x;
  out[i + 1] = t.y;
  out[i + 2] = t.z;
  out[i + 3] = q.x;
  out[i + 4] = q.y;
  out[i + 5] = q.z;
  out[i + 6] = q.w;
}

/** Angle in radians of `child` about `axis` (in the parent frame), relative to `parent`. */
export function jointAngle(parent: RigidBody, child: RigidBody, axis: V3): number {
  const q = relative(parent.rotation(), child.rotation());
  return 2 * Math.atan2(dot(q, axis), q.w);
}

/** Constant-speed motion along a polyline. */
class Path {
  private readonly cum: number[] = [0];

  constructor(
    private readonly pts: [number, number][],
    private readonly speed: number,
    private readonly loop: boolean,
  ) {
    for (let i = 1; i < pts.length; i++)
      this.cum.push(
        this.cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]),
      );
  }

  at(t: number): [number, number] {
    const total = this.cum.at(-1)!;
    if (total === 0) return this.pts[0]!;
    let d = this.speed * t;
    // A looping path goes there and back, so it never jumps.
    if (this.loop) {
      d %= 2 * total;
      if (d > total) d = 2 * total - d;
    } else d = Math.min(d, total);
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i]! < d) i++;
    const f = (d - this.cum[i - 1]!) / (this.cum[i]! - this.cum[i - 1]! || 1);
    const a = this.pts[i - 1]!,
      b = this.pts[i]!;
    return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])];
  }
}
