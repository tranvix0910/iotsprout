import type {
  Collider,
  ColliderDesc,
  ImpulseJoint,
  RevoluteImpulseJoint,
  RigidBody,
  World as RapierWorld,
} from "@dimforge/rapier3d-compat";
import { Battery } from "./forces/battery";
import {
  dcMotorConstants,
  dcMotorDrive,
  dcMotor,
  supplyCurrent,
  type DcMotorConstants,
} from "./forces/dcMotor";
import { FNV_OFFSET, fnv1a } from "./hash";
import { dot, relative, rotate, yaw, type Quat, type V3 } from "./math";
import { cross } from "./forces/contact";
import { RAPIER } from "./rapier";
import { Rng } from "./rng";
import {
  bodyPrimitives,
  massShares,
  parseRobotSpec,
  partFriction,
  placeParts,
  primitiveBounds,
  principal,
  robotBattery,
  robotMass,
  type AnyRobotSpecInput,
  type PlacedPart,
  type PlacedPrimitive,
  type Primitive,
  type RobotSpec,
} from "@iotsprout/robot";
import { differentialPlugin } from "./forces/differential";
import { ackermannAngle } from "./forces/steering";
import { servoPlugin, stepperPlugin } from "./forces/joints";
import { buildRotors, flightPlugin, type RotorState } from "./flight";
import { aeroPlugin, buildAero, rollingPlugin, type RotorHeadState, type WingState } from "./aero";
import { envelopePlugin, type EnvelopeState } from "./forces/envelope";
import { marinePlugin, sheetPlugin } from "./marine";
import { conveyorPlugin } from "./forces/conveyor";
import { launcherPlugin } from "./forces/launcher";
import { toolPlugin, type ToolMarks } from "./forces/tools";
import { rollerWheelPlugin, type RollerWheel } from "./forces/rollerWheel";
import { trackPlugin, type Track } from "./forces/track";
import { suspensionPlugin, type Strut } from "./forces/suspension";
import { tirePlugin, type Tire } from "./forces/tire";
import { opponentPlugin, type OpponentState } from "./forces/opponent";
import { suctionPlugin, type SuctionState } from "./forces/suction";
import { cablePlugin, type CableState } from "./forces/cable";
import { anisotropicPlugin, type AnisotropicSkid } from "./forces/anisotropic";
import { musclePlugin, type MuscleState } from "./forces/humanArm";
import {
  rampCorners,
  signalAt,
  worldSpec,
  type Signal,
  type WorldSpec,
  type WorldSpecInput,
} from "./worldSpec";

/** The fixed physics step, seconds. Firmware and physics advance together in 1 ms steps. */
export const STEP_S = 0.001;
/** Solver iterations for robots with servo joints or closed linkages; others keep Rapier's 4. */
export const LEG_SOLVER_ITERATIONS = 16;
/** Floats per body in a pose buffer: position x, y, z then quaternion x, y, z, w. */
export const POSE_STRIDE = 7;

/** A body whose pose is streamed to the page, in pose-buffer order. */
export interface BodyInfo {
  id: string;
  /** chassis: the robot's root body; wheel: a body carrying a wheel; link: any other robot body. */
  kind: "chassis" | "wheel" | "link" | "movable" | "scripted" | "projectile";
}

/**
 * Something that adds behaviour to a world: a force model, an actuator bridge (firmware output
 * to world input), a sensor bridge (world state to firmware input). Hooks run in the order the
 * plugins were added, every 1 ms step:
 *
 *   beforeStep (apply forces, set joint motors) → Rapier step → afterStep (read sensors)
 *
 * Plugins must take all randomness from `world.rng` (sensor noise) or `world.physicsRng`
 * (anything that changes forces, such as gusts) and must not read wall-clock time, so runs stay
 * deterministic. Replay rebuilds the world without sensors, so force randomness must never share
 * a stream with sensor noise.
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

/** A revolute joint driven by a DC motor: a wheel, or any other motorised shaft. */
export interface Wheel {
  /** The joint id. */
  id: string;
  /** The child body (the wheel). */
  body: RigidBody;
  joint: RevoluteImpulseJoint;
  /**
   * Joint axis in the parent frame (the robot's rest frame). For wheels, positive speed about
   * it drives the robot forward.
   */
  axis: V3;
  /**
   * The motor and the share of it this joint gets: 1 for its own motor, 1/n for one of n
   * joints on the same motor part (a differential splits one motor over its axle shafts).
   */
  motor?: { actuator: string; constants: DcMotorConstants; share: number };
  /** Last motor winding current, A. */
  current: number;
  /** Last current drawn from the battery for this joint's motor share, A (see supplyCurrent). */
  supply: number;
}

export interface WorldOptions {
  /** Seeds world.rng (sensor noise, generated sandboxes) and world.physicsRng (gusts). Default 1. */
  seed?: number;
  plugins?: WorldPlugin[];
}

/** Robots in one sandbox, the first included (T15.27): collision groups allow 15. */
export const MAX_FLEET = 15;

/**
 * Collision groups of robot `index`'s colliders: member of group 1 + index, interacting with
 * every group but its own, so a robot never collides with itself but does with other robots.
 * Everything else keeps Rapier's default (all groups). Robot 0 is member of group 1.
 */
const robotGroups = (index: number) => {
  const member = 1 << (1 + index);
  return (member << 16) | (0xffff & ~member);
};
const IDENTITY: Quat = { x: 0, y: 0, z: 0, w: 1 };
/** Quaternion product a·b: rotate by b, then by a. */
const mulQ = (a: Quat, b: Quat): Quat => ({
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
});
const v3 = (v: readonly number[]): V3 => ({ x: v[0]!, y: v[1]!, z: v[2]! });
const q4 = (q: readonly number[]): Quat => ({ x: q[0]!, y: q[1]!, z: q[2]!, w: q[3]! });

/**
 * A physics sandbox with one robot in it, built from a RobotSpec (packages/robot; older
 * versions are migrated) and a WorldSpec. Each robot body is a rigid body whose colliders are
 * the parts' geometry primitives, each with its share of the part's mass; joints become
 * Rapier impulse joints. DC-driven revolute joints are in `wheels`; servo and stepper drives
 * add a servoPlugin or stepperPlugin (servos start centred, the rest pose). Call
 * initPhysics() once before creating one. Not thread-safe; one World per worker or test.
 *
 * Several robots (T15.27): `addGuest` puts another copy of the robot at the next place of the
 * sandbox's `fleet` list, in the same Rapier world. Each robot is its own World object (its
 * inputs, plugins, sensors, battery and hash) sharing the host's physics, floor and objects;
 * the host's step() steps them all with one physics step. Robots collide with each other.
 */
export class World {
  readonly spec: WorldSpec;
  /** The seed the host world was made with. */
  readonly seed: number;
  /** The robot's place in its fleet: 0 for the host, 1… for guests. */
  readonly index: number;
  /** The host world of a guest robot. */
  readonly host: World | undefined;
  /** The other robots in this sandbox, in fleet order (host only). */
  readonly guests: World[] = [];
  readonly robotSpec: RobotSpec;
  readonly physics: RapierWorld;
  /** Sensor noise. */
  readonly rng: Rng;
  /** Randomness that changes forces (gusts), apart from sensor noise so replay matches live. */
  readonly physicsRng: Rng;
  readonly chassis: RigidBody;
  readonly wheels: Wheel[] = [];
  /** Every revolute joint by id, driven or free (a pendulum pivot), for encoders. */
  readonly shafts = new Map<string, Wheel>();
  /** Rubber tracks (W7): belt state per track, driven by the track model, not a joint. */
  readonly tracks: Track[] = [];
  /** Rapier joints built from the spec's joints, by joint id (servo and stepper joints excluded). */
  readonly joints = new Map<string, ImpulseJoint>();
  readonly battery: Battery | undefined;
  /** Bodies by id: "chassis", wheel and caster ids, movable and scripted object ids. */
  readonly bodies = new Map<string, RigidBody>();
  /** Bodies in pose-buffer order. */
  readonly streamed: BodyInfo[] = [];
  /** The robot's own bodies (root first), which its sensors must not see. */
  readonly robotBodies: RigidBody[] = [];
  /** Colliders of each robot part instance, by instance id (belts, tools, sensors). */
  readonly partColliders = new Map<string, Collider[]>();
  /** Where each robot part instance sits: its body and pose in that body's frame. */
  readonly partPoses = new Map<string, { body: RigidBody; at: V3; rot: Quat; part: PlacedPart }>();
  /** Marks the robot's tools left (pen strokes, laser dots, cuts, filament); see forces/tools.ts. */
  readonly marks: ToolMarks[] = [];
  /** Conveyor belt surface speeds by part id, m/s (forces/conveyor.ts). */
  readonly beltSpeeds = new Map<string, number>();
  /** Suction cups by part id (forces/suction.ts). */
  readonly suction = new Map<string, SuctionState>();
  /** Cable clamps by part id (forces/cable.ts). */
  readonly cables = new Map<string, CableState>();
  /** The wearer's muscles by id (forces/humanArm.ts), read by EMG sensors. */
  readonly muscles = new Map<string, MuscleState>();
  /** Parts with direction-dependent friction (forces/anisotropic.ts). */
  readonly skids: AnisotropicSkid[] = [];
  /** Steps taken so far; time is steps × STEP_S. */
  steps = 0;
  /** Every input change so far, for replay. */
  readonly recording: InputEvent[] = [];
  /**
   * Forces force models applied in the last step, by id, for the page's thrust and lift
   * overlays: application point and force in the world frame, N. Cleared before each step.
   */
  readonly forces = new Map<string, { at: V3; force: V3 }>();
  /** Rotors (brushless motor + prop pairs) of the robot, with their speed and thrust. */
  readonly rotors: RotorState[] = [];
  /** Wings and helicopter rotor heads of the robot (aero.ts), for telemetry and tests. */
  readonly wings: WingState[] = [];
  readonly rotorHeads: RotorHeadState[] = [];
  /** Air velocity this step (steady wind + gust), m/s, world frame. */
  wind: V3 = { x: 0, y: 0, z: 0 };
  /** Wheels whose wheel kind is "tire": the tyre force model sets their grip every step. */
  readonly tires: Tire[] = [];
  /** Prismatic joints with a spring: the suspension force model drives them every step. */
  readonly struts: Strut[] = [];
  /** Built-in opponent robots (W14) and the duties their AI chose this step. */
  readonly opponents: OpponentState[] = [];
  private readonly inputs = new Map<string, number>();
  private stepping = false;
  private staged: [string, number][] = [];
  private readonly plugins: WorldPlugin[] = [];
  private readonly streamedBodies: RigidBody[] = [];
  private readonly scriptedPaths: { body: RigidBody; path: Path; y: number }[] = [];
  /** Colliders of the movable objects, refreshed before every step (see step()). */
  private readonly movableColliders: Collider[] = [];
  /** Traffic light and sign faces, recoloured from their scripts every step for sensors. */
  private readonly signalFaces: { signal: Signal; handle: number }[] = [];
  private hash_ = FNV_OFFSET;
  private readonly hashBuf = new Float32Array(POSE_STRIDE);

  constructor(
    robot: AnyRobotSpecInput,
    world: WorldSpecInput,
    options: WorldOptions = {},
    guestOf?: World,
  ) {
    this.robotSpec = parseRobotSpec(robot);
    this.host = guestOf;
    this.seed = options.seed ?? 1;
    if (guestOf) {
      this.index = guestOf.guests.length + 1;
      if (this.index >= MAX_FLEET) throw new Error(`At most ${MAX_FLEET} robots in one sandbox`);
      this.spec = guestOf.spec;
      // Each robot draws its own noise, so adding a robot never changes the others' runs.
      this.rng = new Rng((options.seed ?? 1) + 7919 * this.index);
      this.physicsRng = new Rng((((options.seed ?? 1) ^ 0x9e3779b9) + 7919 * this.index) >>> 0);
      this.physics = guestOf.physics;
      this.floorCollider = guestOf.floorCollider;
      this.colors = guestOf.colors;
      this.ground = guestOf.ground;
    } else {
      this.index = 0;
      this.spec = worldSpec.parse(world);
      this.rng = new Rng(options.seed ?? 1);
      this.physicsRng = new Rng(((options.seed ?? 1) ^ 0x9e3779b9) >>> 0);
      const g = this.spec.gravity;
      this.physics = new RAPIER.World({ x: 0, y: -g, z: 0 });
      this.physics.timestep = STEP_S;
      this.colors = new Map();
      this.ground = new Set();
      this.buildWorld();
    }
    const built = this.buildRobot();
    this.chassis = built.chassis;
    const battery = robotBattery(this.robotSpec);
    if (battery) this.battery = new Battery(battery);
    this.addPlugin(motorPlugin);
    if (this.tires.length) this.addPlugin(tirePlugin);
    if (this.struts.length) this.addPlugin(suspensionPlugin(this.struts));
    for (const p of built.plugins) this.addPlugin(p);
    if (this.opponents.length) this.addPlugin(opponentPlugin(this.opponents));
    if (this.spec.water) this.addPlugin(marinePlugin());
    if (this.robotSpec.belts.length)
      this.addPlugin(conveyorPlugin(this.robotSpec.belts, this.beltSpeeds));
    for (const l of this.robotSpec.launchers) this.addPlugin(launcherPlugin(l));
    if (this.robotSpec.tools.length) this.addPlugin(toolPlugin(this.robotSpec.tools));
    if (this.robotSpec.suction.length)
      this.addPlugin(suctionPlugin(this.robotSpec.suction, this.suction));
    if (this.robotSpec.cables.length)
      this.addPlugin(cablePlugin(this.robotSpec.cables, this.cables));
    if (this.skids.length) this.addPlugin(anisotropicPlugin(this.skids));
    if (this.robotSpec.muscles.length)
      this.addPlugin(musclePlugin(this.robotSpec.muscles, this.muscles));
    for (const p of options.plugins ?? []) this.addPlugin(p);
    // Rotors and wind last: they read the throttles the actuator bridge set this step. Anything
    // that flies (rotors or a gas envelope) feels the wind and the air's drag.
    if (built.aero) this.addPlugin(aeroPlugin(built.aero, STEP_S));
    if (this.rotors.length || built.floats || built.aero) {
      // A winged robot's drag comes from its wings and drag areas (aero.ts), not its box.
      const size: [number, number, number] = built.aero?.wings.length ? [0, 0, 0] : built.size;
      this.addPlugin(
        flightPlugin(
          this.rotors,
          { x: size[1] * size[2], y: size[0] * size[2], z: size[0] * size[1] },
          STEP_S,
        ),
      );
    }
  }

  get timeS(): number {
    return this.steps * STEP_S;
  }

  get timeMs(): number {
    return this.steps;
  }

  /**
   * Hash of the chassis pose (every robot body's, for a fixed robot) after every step so far:
   * equal hashes mean equal trajectories.
   */
  get trajectoryHash(): number {
    return this.hash_;
  }

  addPlugin(p: WorldPlugin): void {
    this.plugins.push(p);
    p.setup?.(this);
  }

  /**
   * An actuator command (motor duty −1…1, servo pulse µs, stepper position in steps). Set
   * between steps, it applies to the next step. Set by a plugin during a step, it is held until
   * that step ends, so every plugin sees it from the next step on whatever order plugins run in,
   * and the recording (and so a replay) puts it at the step that first uses it.
   */
  setInput(id: string, value: number): void {
    if (!Number.isFinite(value)) return;
    if (this.stepping) {
      this.staged.push([id, value]);
      return;
    }
    if (this.inputs.get(id) === value) return;
    this.inputs.set(id, value);
    this.recording.push({ step: this.steps, id, value });
  }

  input(id: string, fallback = 0): number {
    return this.inputs.get(id) ?? fallback;
  }

  /** Every actuator input set so far and its current value. */
  inputValues(): Record<string, number> {
    return Object.fromEntries(this.inputs);
  }

  /**
   * Another robot in this sandbox, at the next place in the sandbox's `fleet` list (T15.27),
   * with its own plugins (the bridges to its own board). Host only; step() steps it too.
   */
  addGuest(plugins: WorldPlugin[] = [], robot: AnyRobotSpecInput = this.robotSpec): World {
    if (this.host) throw new Error("Add robots to the host world");
    if (this.steps) throw new Error("Add robots before the first step");
    if (this.guests.length >= this.spec.fleet.length)
      throw new Error(`The sandbox has places for ${this.spec.fleet.length + 1} robots`);
    const guest = new World(robot, this.spec, { seed: this.seed, plugins }, this);
    this.guests.push(guest);
    return guest;
  }

  /** Advances the world (and every guest robot) by one fixed 1 ms step. */
  step(): void {
    if (this.host) throw new Error("A guest robot steps with its host world");
    const all = this.guests.length ? [this, ...this.guests] : [this];
    for (const w of all) {
      w.forces.clear();
      w.stepping = true;
    }
    try {
      for (const w of all) for (const p of w.plugins) p.beforeStep?.(w);
      // Rapier reuses a resting contact's normal while the two colliders barely move against
      // each other, so a ball resting on a plate that tilts slowly under it would never roll.
      // Marking the movable's collider as moved (its offset is always zero) makes Rapier
      // compute the contact afresh each step.
      for (const c of this.movableColliders) c.setTranslationWrtParent({ x: 0, y: 0, z: 0 });
      for (const s of this.scriptedPaths) {
        const [x, z] = s.path.at((this.steps + 1) * STEP_S);
        s.body.setNextKinematicTranslation({ x, y: s.y, z });
      }
      this.physics.step();
      for (const w of all) w.steps++;
      for (const f of this.signalFaces)
        this.colors.set(f.handle, signalAt(f.signal, this.steps).color);
      for (const w of all) for (const p of w.plugins) p.afterStep?.(w);
    } finally {
      for (const w of all) w.stepping = false;
    }
    for (const w of all) w.endStep();
  }

  /** Applies inputs plugins set during the step and folds the step into the hash. */
  private endStep(): void {
    const staged = this.staged;
    this.staged = [];
    for (const [id, value] of staged) this.setInput(id, value);
    // A fixed robot's root never moves: hash every robot body, so the arm's motion counts.
    for (const b of this.robotSpec.fixed ? this.robotBodies : [this.chassis]) {
      writePose(b, this.hashBuf, 0);
      this.hash_ = fnv1a(this.hash_, new Uint32Array(this.hashBuf.buffer));
    }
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

  /** Shaft speed of a driven joint relative to its parent, rad/s, positive about its axis. */
  wheelSpeed(w: Wheel): number {
    const parent = w.joint.body1();
    const a = w.body.angvel(),
      c = parent.angvel();
    const axis = rotate(parent.rotation(), w.axis);
    return dot({ x: a.x - c.x, y: a.y - c.y, z: a.z - c.z }, axis);
  }

  /** Releases the WASM memory (the host's; a guest shares it). */
  free(): void {
    if (!this.host) this.physics.free();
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
  readonly colors: Map<number, string>;
  /** Colliders the robot drives on rather than bumps into: the floor and ramps. */
  readonly ground: Set<number>;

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
    this.ground.add(this.floorCollider.handle);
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
    for (const r of this.spec.ramps) {
      const c = this.fixed(
        RAPIER.ColliderDesc.convexHull(new Float32Array(rampCorners(r).flat()))!.setFriction(
          r.friction,
        ),
        { x: 0, y: 0, z: 0 },
        IDENTITY,
      );
      this.colors.set(c.handle, r.color);
      this.ground.add(c.handle);
    }
    for (const g of this.spec.gates) {
      // Two 2 cm posts and a bar over the opening; the opening itself is free space.
      const post = 0.02;
      const top = g.elevation + g.height;
      const rot = yaw(g.heading);
      const side = rotate(rot, { x: 0, y: 0, z: g.width / 2 + post / 2 });
      for (const k of [-1, 1]) {
        const c = this.fixed(
          RAPIER.ColliderDesc.cuboid(post / 2, (top + post) / 2, post / 2),
          { x: g.center[0] + k * side.x, y: (top + post) / 2, z: g.center[1] + k * side.z },
          rot,
        );
        this.colors.set(c.handle, g.color);
      }
      const bars = g.elevation > post ? [top + post / 2, g.elevation - post / 2] : [top + post / 2];
      // A gate in the air (a drone gate) also has a bottom bar.
      for (const y of bars) {
        const bar = this.fixed(
          RAPIER.ColliderDesc.cuboid(post / 2, post / 2, g.width / 2 + post),
          { x: g.center[0], y, z: g.center[1] },
          rot,
        );
        this.colors.set(bar.handle, g.color);
      }
    }
    for (const s of this.spec.signals) {
      const [x, z] = s.position;
      const rot = yaw(s.heading);
      this.fixed(RAPIER.ColliderDesc.cylinder(s.height / 2, 0.008), { x, y: s.height / 2, z });
      // The face: a lamp box or a sign plate on top of the post.
      const face =
        s.kind === "light"
          ? RAPIER.ColliderDesc.cuboid(0.02, 0.04, 0.02)
          : RAPIER.ColliderDesc.cuboid(0.004, 0.035, 0.035);
      const c = this.fixed(face, { x, y: s.height, z }, rot);
      this.colors.set(c.handle, signalAt(s, 0).color);
      this.signalFaces.push({ signal: s, handle: c.handle });
    }
    for (const sh of this.spec.sheets) {
      const c = this.fixed(
        RAPIER.ColliderDesc.cuboid(sh.size[0] / 2, sh.thickness / 2, sh.size[1] / 2).setFriction(
          sh.friction,
        ),
        { x: sh.center[0], y: sh.top - sh.thickness / 2, z: sh.center[1] },
      );
      this.colors.set(c.handle, sh.color);
    }
    for (const o of this.spec.obstacles) {
      const [x, y, z] = o.position;
      const c = this.fixed(shapeDesc(o).setFriction(o.friction), { x, y, z }, yaw(o.heading));
      this.colors.set(c.handle, o.color);
    }
    this.spec.movables.forEach((m, i) => {
      const [x, y, z] = m.position;
      const body = this.physics.createRigidBody(
        // Awake at rest too: a robot body moving under it (a tilting plate) does not wake it.
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(x, y, z)
          .setRotation(yaw(m.heading))
          .setCanSleep(false),
      );
      const c = this.collider(shapeDesc(m).setFriction(m.friction).setMass(m.mass), body);
      this.colors.set(c.handle, m.color);
      this.movableColliders.push(c);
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
    for (const o of this.spec.opponents) {
      // A frictionless box: the opponent model (forces/opponent.ts) adds its wheels' forces.
      const [lx, ly, lz] = o.size;
      const body = this.physics.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(o.position[0], this.floorHeight(...o.position) + ly / 2, o.position[1])
          .setRotation(yaw(o.heading))
          .setCanSleep(false),
      );
      const collider = this.collider(
        RAPIER.ColliderDesc.cuboid(lx / 2, ly / 2, lz / 2)
          .setFriction(0)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setMass(o.mass),
        body,
      );
      this.colors.set(collider.handle, o.color);
      // Streamed like a pushable object, so the page draws it and lists its position.
      this.stream(o.id, "movable", body);
      this.opponents.push({ spec: o, body, collider, duties: [0, 0] });
    }
  }

  private buildRobot(): {
    chassis: RigidBody;
    plugins: WorldPlugin[];
    /** Size of the robot's collider bounding box along x, y, z, m. */
    size: [number, number, number];
    /** It has a gas envelope. */
    floats: boolean;
    aero?: NonNullable<ReturnType<typeof buildAero>>;
  } {
    const r = this.robotSpec;
    const placed = placeParts(r);
    const prims = new Map(r.bodies.map((b) => [b.id, bodyPrimitives(r, b.id, placed)]));
    const spawn = this.index ? this.spec.fleet[this.index - 1]! : this.spec.spawn;
    // Pitch about the robot's right (+z), then heading about +y.
    const half = (spawn.pitch * Math.PI) / 360;
    const pitch: Quat = { x: 0, y: 0, z: Math.sin(half), w: Math.cos(half) };
    // Lift the robot so its lowest collider touches the floor (after the pitch).
    let lowest = Infinity;
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (const b of r.bodies)
      for (const p of prims.get(b.id)!)
        if (p.prim.collide) {
          const bb = primitiveBounds(p.prim, p.at, p.rot);
          for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k]!, b.at[k]! + bb.min[k]!);
            hi[k] = Math.max(hi[k]!, b.at[k]! + bb.max[k]!);
          }
          // The lowest corner after the spawn pitch.
          for (const x of [bb.min[0], bb.max[0]])
            for (const y of [bb.min[1], bb.max[1]])
              for (const z of [bb.min[2], bb.max[2]])
                lowest = Math.min(
                  lowest,
                  rotate(pitch, v3([b.at[0] + x, b.at[1] + y, b.at[2] + z])).y,
                );
        }
    const size = [0, 1, 2].map((k) => (hi[k]! > lo[k]! ? hi[k]! - lo[k]! : 0)) as [
      number,
      number,
      number,
    ];
    if (!Number.isFinite(lowest)) lowest = 0;
    const rot = mulQ(yaw(spawn.heading), pitch);
    const [px, pz] = spawn.position;
    const lift = spawn.elevation ?? 0;
    const origin = { x: px, y: this.floorHeight(px, pz) + lift - lowest, z: pz };

    const wheelBodies = new Set(
      placed.filter((p) => p.def.wheel && p.def.wheel.kind !== "caster").map((p) => p.body),
    );
    // Bodies carrying a roller wheel or a track: the world gives them a contact model.
    const special = new Map(
      placed
        .filter((p) => p.def.wheel && ["mecanum", "omni", "track"].includes(p.def.wheel.kind))
        .map((p) => [p.body, p.def] as const),
    );
    const rollers: RollerWheel[] = [];
    const root = r.bodies[0]!.id;
    const bodies = new Map<string, RigidBody>();
    const tireColliders: TireCollider[] = [];
    for (const b of r.bodies) {
      const p = rotate(rot, v3(b.at));
      // A fixed robot (an arm, a plotter) has its root bolted to the floor where it spawns.
      const desc =
        r.fixed && b.id === root ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic();
      const body = this.physics.createRigidBody(
        desc
          .setTranslation(origin.x + p.x, origin.y + p.y, origin.z + p.z)
          .setRotation(rot)
          .setCanSleep(false),
      );
      if (b.fixedRotation) body.setEnabledRotations(false, false, false, true);
      bodies.set(b.id, body);
      this.robotBodies.push(body);
      tireColliders.push(...this.buildColliders(r, b.id, body, placed, prims.get(b.id)!));
      this.stream(b.id, b.id === root ? "chassis" : wheelBodies.has(b.id) ? "wheel" : "link", body);
    }

    const plugins: WorldPlugin[] = [];
    const parts = new Map(placed.map((p) => [p.instance.id, p.def]));
    this.rotors.push(...buildRotors(r, placed, bodies));
    // Gas envelopes (a blimp's bag) lift their body at the envelope's centre.
    const envelopes: EnvelopeState[] = placed
      .filter((p) => p.def.envelope)
      .map((p) => {
        const o = r.bodies.find((b) => b.id === p.body)!.at;
        const q = { x: p.rot[0], y: p.rot[1], z: p.rot[2], w: p.rot[3] };
        return {
          id: p.instance.id,
          params: p.def.envelope!,
          body: bodies.get(p.body)!,
          at: { x: p.at[0] - o[0], y: p.at[1] - o[1], z: p.at[2] - o[2] },
          axis: rotate(q, { x: 1, y: 0, z: 0 }),
        };
      });
    if (envelopes.length) plugins.push(envelopePlugin(envelopes, STEP_S));
    // DC-driven joints per motor part: more than one is a differential.
    const sharers = new Map<string, number>();
    for (const j of r.joints)
      if (j.drive?.motor && parts.get(j.drive.motor)?.motor)
        sharers.set(j.drive.motor, (sharers.get(j.drive.motor) ?? 0) + 1);
    for (const j of r.joints) {
      const parent = bodies.get(j.parent)!,
        child = bodies.get(j.child)!;
      const pAt = r.bodies.find((b) => b.id === j.parent)!.at;
      const cAt = r.bodies.find((b) => b.id === j.child)!.at;
      const a1 = v3([j.anchor[0] - pAt[0], j.anchor[1] - pAt[1], j.anchor[2] - pAt[2]]);
      const a2 = v3([j.anchor[0] - cAt[0], j.anchor[1] - cAt[1], j.anchor[2] - cAt[2]]);
      const n = Math.hypot(...j.axis) || 1;
      const axis = v3([j.axis[0] / n, j.axis[1] / n, j.axis[2] / n]);
      const drive = j.drive;
      const def = drive?.motor ? parts.get(drive.motor) : undefined;
      const input = drive?.input ?? j.id;
      // A driven prismatic joint (a belt or lead-screw axis, a rack) moves `lead` m per motor turn.
      const prismatic = j.type === "prismatic" && drive?.lead !== undefined;
      const mount = {
        parent,
        child,
        anchorParent: a1,
        anchorChild: a2,
        axis,
        lead: prismatic ? drive.lead : undefined,
        limits: prismatic && j.limits ? j.limits : undefined,
      };
      const wheelDef = special.get(j.child);
      if (wheelDef?.wheel?.kind === "track" && j.type === "revolute") {
        // The track is bolted to the hull; its motor turns the belt (track.ts), not a joint.
        this.physics
          .createImpulseJoint(
            RAPIER.JointData.fixed(a1, IDENTITY, a2, IDENTITY),
            parent,
            child,
            true,
          )
          .setContactsEnabled(false);
        const params = drive?.params ?? def?.motor;
        this.tracks.push({
          id: j.id,
          body: child,
          hull: parent,
          colliders: collidersOf(child),
          radius: wheelDef.wheel.radius,
          mass: wheelDef.mass,
          friction: wheelDef.wheel.friction,
          // Positive drive about the axle moves the belt's lower run backward: forward travel.
          forward: cross(axis, { x: 0, y: 1, z: 0 }),
          motor: params ? { actuator: input, constants: dcMotorConstants(params) } : undefined,
          state: { speed: 0, current: 0, supply: 0 },
        });
        continue;
      }
      // Rapier's default 4 solver iterations let a chain of servo joints under load sag by up
      // to 25° (measured on the hexapod) and closed linkages slip (the Jansen walker made 40%
      // of its stride); 16 hold every leg within 2° of its set point.
      if (def?.servo || j.loop) this.physics.numSolverIterations = LEG_SOLVER_ITERATIONS;
      // Servo and stepper plugins make their own joint.
      if (def?.servo && (j.type === "revolute" || prismatic)) {
        const zero = def.servo.range / 2;
        const ack = j.ackermann;
        // A steering knuckle turns by the Ackermann angle for its side, from the servo's angle.
        const map = ack
          ? (deg: number) => ackermannAngle(deg, ack.wheelbase, j.anchor[2], ack.maxSteer)
          : undefined;
        plugins.push(servoPlugin(input, def.servo, mount, zero, zero, map).plugin);
        continue;
      }
      if (def?.stepper && (j.type === "revolute" || prismatic)) {
        plugins.push(stepperPlugin(input, def.stepper, mount).plugin);
        continue;
      }
      const data =
        j.type === "revolute"
          ? RAPIER.JointData.revolute(a1, a2, axis)
          : j.type === "prismatic"
            ? RAPIER.JointData.prismatic(a1, a2, axis)
            : j.type === "ball"
              ? RAPIER.JointData.spherical(a1, a2)
              : RAPIER.JointData.fixed(a1, IDENTITY, a2, IDENTITY);
      const joint = this.physics.createImpulseJoint(data, parent, child, true);
      joint.setContactsEnabled(false);
      // Rapier 0.21 ignores `limits` on JointData; set them on the joint itself.
      if (j.limits && (j.type === "revolute" || j.type === "prismatic")) {
        const k = j.type === "revolute" ? Math.PI / 180 : 1;
        (joint as RevoluteImpulseJoint).setLimits(j.limits[0] * k, j.limits[1] * k);
      }
      const release = j.release;
      if (release) {
        let held = true;
        plugins.push({
          name: `release:${j.id}`,
          beforeStep: (w) => {
            if (!held || !(w.input(release.input, -Infinity) > release.above)) return;
            held = false;
            w.physics.removeImpulseJoint(joint, true);
          },
        });
      }
      if (j.spring && j.type === "prismatic")
        // A suspension strut: forces/suspension.ts pushes the child back to its rest position.
        this.struts.push({
          id: j.id,
          parent,
          child,
          anchorParent: a1,
          anchorChild: a2,
          axis,
          stiffness: j.spring.stiffness,
          damping: j.spring.damping,
          extension: 0,
        });
      this.joints.set(j.id, joint);
      const sheet = j.sheet;
      const winch = sheet && parts.get(sheet.winch)?.servo;
      if (sheet && winch && j.type === "revolute")
        plugins.push(sheetPlugin(j.id, sheet.input ?? j.id, winch, sheet.maxDeg));
      const params = drive?.params ?? def?.motor;
      if (j.type === "revolute")
        this.shafts.set(j.id, {
          id: j.id,
          body: child,
          joint: joint as RevoluteImpulseJoint,
          axis,
          current: 0,
          supply: 0,
        });
      if (params && j.type === "revolute") {
        const rj = joint as RevoluteImpulseJoint;
        rj.configureMotorModel(RAPIER.MotorModel.ForceBased);
        // An unpowered joint turns freely; a motor joint starts braked (duty 0).
        this.wheels.push({
          id: j.id,
          body: child,
          joint: rj,
          axis,
          motor: {
            actuator: input,
            constants: dcMotorConstants(params),
            share: drive?.motor ? 1 / (sharers.get(drive.motor) ?? 1) : 1,
          },
          current: 0,
          supply: 0,
        });
      }
      if (wheelDef?.wheel && j.type === "revolute" && wheelDef.wheel.kind !== "track")
        rollers.push({
          id: j.id,
          body: child,
          parent,
          axis,
          colliders: collidersOf(child),
          angle: wheelDef.wheel.rollerAngle ?? 90,
          friction: wheelDef.wheel.friction,
        });
    }
    if (rollers.length) plugins.push(rollerWheelPlugin(rollers));
    if (this.tracks.length) plugins.push(trackPlugin(this.tracks));
    // Tyres: wheel parts of kind "tire" on a revolute joint get the tyre model's grip.
    for (const t of tireColliders) {
      if (!r.joints.some((x) => x.child === t.body && x.type === "revolute")) continue;
      this.tires.push({
        id: t.part,
        body: bodies.get(t.body)!,
        collider: t.collider,
        radius: t.radius,
        peak: t.peak,
        slip: 0,
        grip: 0,
      });
    }
    if (r.differential) plugins.push(differentialPlugin(r.differential));
    const aero = buildAero(r, placed, bodies);
    if (aero) {
      this.wings.push(...aero.wings);
      this.rotorHeads.push(...aero.heads);
    }
    // Free axles with rolling resistance (a plane's wheels on grass).
    const rolling = r.joints.flatMap((j) => {
      const def = placed.find((p) => p.body === j.child && p.def.wheel?.rollingResistance)?.def;
      if (j.type !== "revolute" || j.drive || !def) return [];
      const n = Math.hypot(...j.axis) || 1;
      return [
        {
          body: bodies.get(j.child)!,
          parent: bodies.get(j.parent)!,
          axis: v3([j.axis[0] / n, j.axis[1] / n, j.axis[2] / n]),
          radius: def.wheel!.radius,
          crr: def.wheel!.rollingResistance!,
        },
      ];
    });
    if (rolling.length) {
      plugins.push(rollingPlugin(rolling, robotMass(r).mass, this.spec.gravity, STEP_S));
      // Three free axles under a light airframe chatter at Rapier's default 4 iterations: a
      // parked trainer shook its IMU at up to 2.3 °/s, so its gyro calibration never settled.
      // 16 iterations bring that to 0.5 °/s.
      this.physics.numSolverIterations = LEG_SOLVER_ITERATIONS;
    }
    // A hand launch: every body starts moving forward along the spawn heading. With
    // `launchMs` the robot is held still at its spawn pose until then (the firmware calibrates
    // its gyro in the launcher's hand), and thrown at that step.
    const launch = this.spec.spawn.speed;
    const launchAt = this.spec.spawn.launchMs ?? 0;
    if (launch) {
      const f = rotate(rot, { x: launch, y: 0, z: 0 });
      if (launchAt === 0) for (const b of bodies.values()) b.setLinvel(f, true);
      else {
        const held = [...bodies.values()].map((b) => ({ b, at: b.translation(), q: b.rotation() }));
        const still = { x: 0, y: 0, z: 0 };
        plugins.push({
          name: "launcher",
          beforeStep(w) {
            if (w.steps > launchAt) return;
            for (const h of held) {
              h.b.setTranslation(h.at, true);
              h.b.setRotation(h.q, true);
              h.b.setAngvel(still, true);
              h.b.setLinvel(w.steps === launchAt ? f : still, true);
            }
          },
        });
      }
    }
    return { chassis: bodies.get(root)!, plugins, size, floats: envelopes.length > 0, aero };
  }

  /** Colliders of one body, each with its share of the part's mass (geometry.ts). */
  private buildColliders(
    r: RobotSpec,
    bodyId: string,
    body: RigidBody,
    placed: PlacedPart[],
    prims: PlacedPrimitive[],
  ): TireCollider[] {
    // bodyPrimitives lists the parts' primitives first, in part order, then the custom shapes.
    const masses: { mass: number; friction: number; part?: PlacedPart }[] = [];
    for (const p of placed)
      if (p.body === bodyId) {
        const b = r.bodies.find((x) => x.id === bodyId)!;
        this.partPoses.set(p.instance.id, {
          body,
          at: v3([p.at[0] - b.at[0], p.at[1] - b.at[1], p.at[2] - b.at[2]]),
          rot: q4(p.rot),
          part: p,
        });
        const shares = massShares(p.def.geometry, p.def.mass);
        // Roller wheels and tracks get their friction from their contact model, not Rapier.
        const kind = p.def.wheel?.kind;
        // Skids with direction-dependent friction too: the anisotropic model gives their grip.
        const friction =
          kind === "mecanum" || kind === "omni" || kind === "track" || p.def.anisotropic
            ? 0
            : partFriction(p.def);
        for (const m of shares) masses.push({ mass: m, friction, part: p });
      }
    for (const c of r.bodies.find((b) => b.id === bodyId)!.custom)
      masses.push({ mass: c.mass, friction: c.friction ?? 0.8 });
    const tires: TireCollider[] = [];
    prims.forEach(({ prim, at, rot }, i) => {
      const { mass, friction, part } = masses[i]!;
      const desc = shapeOf(prim);
      if (!desc || (!prim.collide && mass === 0)) return;
      const mp = principal(prim, mass);
      desc
        .setTranslation(at[0], at[1], at[2])
        .setRotation(q4(rot))
        .setFriction(friction)
        .setSensor(!prim.collide)
        .setMassProperties(mass, v3(mp.com), v3(mp.principal), q4(mp.frame));
      // Robot bodies never touch each other (a leg folding into the body passes through it).
      // A free body, jointed to nothing (a ballbot's ball), collides with the robot like any
      // object, so wheels can drive it.
      const free = bodyId !== r.bodies[0]!.id && !r.joints.some((j) => j.child === bodyId);
      if (!free) desc.setCollisionGroups(robotGroups(this.index));
      const wheel = part?.def.wheel;
      const tire = wheel?.kind === "tire" && prim.collide;
      // A frictionless part (a ball caster) must stay frictionless against any floor. A tyre's
      // grip is the floor's friction times the tyre model's factor (forces/tire.ts).
      if (friction === 0) desc.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
      if (tire) desc.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply);
      const c = this.collider(desc, body);
      if (part) {
        const list = this.partColliders.get(part.instance.id) ?? [];
        list.push(c);
        this.partColliders.set(part.instance.id, list);
        const aniso = part.def.anisotropic;
        if (aniso && prim.collide) {
          // The part's +x in the body frame is the skid's sliding direction.
          this.skids.push({
            body,
            colliders: [c],
            axis: rotate(q4(part.rot), { x: 1, y: 0, z: 0 }),
            along: aniso.along,
            across: aniso.across,
          });
        }
      }
      if (tire)
        tires.push({
          body: bodyId,
          part: part!.instance.id,
          collider: c,
          radius: wheel.radius,
          peak: wheel.friction,
        });
    });
    return tires;
  }

  /** Streams a body a force model created (a launcher's balls) so the page draws it. */
  addBody(id: string, kind: BodyInfo["kind"], body: RigidBody): void {
    this.stream(id, kind, body);
  }

  private stream(id: string, kind: BodyInfo["kind"], body: RigidBody): void {
    if (this.bodies.has(id)) throw new Error(`Duplicate body id "${id}"`);
    this.bodies.set(id, body);
    this.streamed.push({ id, kind });
    this.streamedBodies.push(body);
  }
}

function collidersOf(body: RigidBody): Collider[] {
  return Array.from({ length: body.numColliders() }, (_, i) => body.collider(i)).filter(
    (c) => !c.isSensor(),
  );
}

interface TireCollider {
  body: string;
  part: string;
  collider: Collider;
  radius: number;
  peak: number;
}

/**
 * The dcMotor force model on every motorised wheel, fed by the battery when there is one. A
 * motor shared by n joints (a differential) drives each with 1/n of its damping, so the axle
 * shafts together get the motor's torque b·(ω₀ − ω_mean), and its current comes from the mean
 * shaft speed.
 */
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
      wheel.joint.configureMotorVelocity(drive.target, drive.damping * m.share);
      wheel.current = dcMotor(m.constants, volts, w.wheelSpeed(wheel)).current * m.share;
      wheel.supply = supplyCurrent(wheel.current, duty);
      total += wheel.supply;
    }
    w.battery?.drain(total, STEP_S);
  },
};

/** Rapier shape of a geometry primitive in its own frame; undefined for a torus (visual only). */
function shapeOf(p: Primitive): ColliderDesc | undefined {
  switch (p.shape) {
    case "box":
      return RAPIER.ColliderDesc.cuboid(p.size[0] / 2, p.size[1] / 2, p.size[2] / 2);
    case "cylinder":
      return RAPIER.ColliderDesc.cylinder(p.height / 2, p.radius);
    case "cone":
      return RAPIER.ColliderDesc.cone(p.height / 2, p.radius);
    case "sphere":
      return RAPIER.ColliderDesc.ball(p.radius);
    case "capsule":
      return RAPIER.ColliderDesc.capsule(p.height / 2, p.radius);
    case "torus":
      return undefined;
    case "extrude": {
      const pts = new Float32Array(p.points.length * 6);
      p.points.forEach(([x, z], i) => {
        pts.set([x, -p.height / 2, z, x, p.height / 2, z], i * 6);
      });
      return RAPIER.ColliderDesc.convexHull(pts) ?? undefined;
    }
  }
}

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
