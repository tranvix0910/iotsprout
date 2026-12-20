import { z } from "zod";
import { MECH_PARTS } from "./catalog";
import { primitive, vec3 } from "./geometry";
import { batteryParams, dcMotorParams } from "./params";

/*
 * RobotSpec: a robot as rigid bodies made of catalog parts, joined by joints. Saved in projects
 * next to the circuit, so it is untrusted input: validated with zod, every count capped so one
 * project cannot build a robot that stalls the simulation worker.
 *
 * Frames: the robot frame has +x forward, +y up and +z to the robot's right (the world puts it
 * on the floor at its spawn point). A body's `at` is its origin in the robot frame; bodies are
 * not rotated at rest, so a joint axis is the same vector in both bodies' frames. Parts sit in
 * their body's frame at `at` with Euler rotation `rot` (degrees, XYZ order, as three.js).
 * Lengths are metres, masses kilograms.
 */

export const ROBOT_SPEC_VERSION = 2;

const finite = z.number().finite();
const id = z.string().min(1).max(64);

/** Where a part attaches: its snap point `snap` sits on snap point `onto` of part `to`. */
export const mount = z.object({ to: id, onto: id, snap: id });

/**
 * A link from a robot part to a part on the circuit canvas, by id. A wheel motor:
 * `{ motor: "m1", driver: "l298n1", channel: "A" }`; a servo: `{ motor: "servo1" }` or
 * `{ driver: "pca1", channel: 3 }`; a sensor: `{ sensor: "sonar1" }`.
 */
export const circuitLink = z
  .object({
    /** The actuator part on the canvas (DC motor, servo, stepper, ESC-driven motor). */
    motor: id.optional(),
    /** The driver board on the canvas (L298N, TB6612FNG, PCA9685, A4988, ESC). */
    driver: id.optional(),
    /** The driver's output: "A"/"B" on a dual H-bridge, 0–15 on a PCA9685. */
    channel: z.union([z.string().min(1).max(8), z.number().int().min(0).max(63)]).optional(),
    /** The sensor part on the canvas this mount carries. */
    sensor: id.optional(),
  })
  .refine((l) => l.motor ?? l.driver ?? l.sensor, "A link needs a motor, driver or sensor id");
export type CircuitLink = z.infer<typeof circuitLink>;

export const partInstance = z.object({
  id,
  /** Catalog id, e.g. "motor-tt" (see MECH_PARTS). */
  part: id,
  at: vec3.default([0, 0, 0]),
  rot: vec3.default([0, 0, 0]),
  mount: mount.optional(),
  link: circuitLink.optional(),
});
export type PartInstance = z.output<typeof partInstance>;

/** A shape that is not a catalog part (a block of wood, a custom plate), with its own mass. */
export const customShape = primitive.and(
  z.object({
    mass: finite.min(0).max(1000),
    /** Collider friction; 0 for a slippery skid. Rapier's default is 0.5. */
    friction: finite.min(0).max(5).optional(),
  }),
);

/**
 * Where a sensor sits on the robot and which circuit part (sim-core device model) it feeds.
 * The sensor bridge (packages/world/src/sensors/bridge.ts) reads the world for each mount and
 * sets the device's inputs. `position` is in the robot frame at rest; `yaw` turns the
 * sensor about +y (0 faces forward, positive to the left) and `pitch` tilts it (positive up,
 * −90 looks straight down). `body` (default the root body) is the body the sensor moves with,
 * e.g. a sonar on a servo-turned head that sweeps with the servo.
 */
export const sensorMount = z.object({
  part: id,
  kind: z.enum([
    "sonar",
    "ir-obstacle",
    "tof",
    "line",
    "imu",
    "compass",
    "barometer",
    "depth",
    "gps",
    "encoder",
    "bumper",
    "load-cell",
    "color",
    "power",
    "lidar",
    "wind",
    "touch-panel",
    "rfid",
    "emg",
    "fsr",
    "camera",
  ]),
  position: vec3.default([0, 0, 0]),
  /** The robot body the sensor is fixed to; the root body when absent. */
  body: id.optional(),
  yaw: finite.min(-360).max(360).default(0),
  pitch: finite.min(-90).max(90).default(0),
  /** Encoder: the revolute joint it counts (a wheel, or a free shaft such as a pendulum pivot). */
  wheel: id.optional(),
  /** Line sensors: eyes across the robot, sensor 1 on the left, and their spacing in m. */
  eyes: z.number().int().min(1).max(16).optional(),
  spacing: finite.positive().max(0.2).optional(),
  /**
   * Bumper: full size of the contact box, m. Touch panel: the panel's full size, with
   * `position` its centre in the frame of `body`, the body it covers.
   */
  size: z
    .tuple([finite.positive().max(2), finite.positive().max(2), finite.positive().max(2)])
    .optional(),
  /**
   * Camera (T15.29): image size in pixels [width, height] (width × height at most 1024 bytes,
   * one greyscale byte each), the full field of view [horizontal, vertical] in degrees, and how
   * often it takes a picture, ms. Defaults 32 × 24, 60° × 45°, every 100 ms.
   */
  resolution: z
    .tuple([z.number().int().min(1).max(128), z.number().int().min(1).max(96)])
    .refine(([w, h]) => w * h <= 1024, "A camera image is at most 1024 pixels")
    .optional(),
  fov: z.tuple([finite.min(1).max(170), finite.min(1).max(170)]).optional(),
  periodMs: z.number().int().min(20).max(5000).optional(),
  /** EMG sensor: the muscle (see `muscles`) whose activation it picks up. */
  muscle: id.optional(),
  /** Noise scale: 0 for exact readings, 1 for the bridge's defaults. */
  noise: finite.min(0).max(10).default(1),
});
export type SensorMount = z.output<typeof sensorMount>;

export const bodySpec = z.object({
  id,
  /** Origin of the body in the robot frame at rest. */
  at: vec3.default([0, 0, 0]),
  parts: z.array(partInstance).max(64).default([]),
  custom: z.array(customShape).max(32).default([]),
  /**
   * The body cannot rotate, only move: what a parallelogram linkage does for a delta robot's
   * effector (R8), so its three lower arms can be single rods on ball joints.
   */
  fixedRotation: z.boolean().default(false),
});
export type BodySpec = z.output<typeof bodySpec>;

/**
 * What moves a joint. `motor` names a part instance (in any body) whose catalog part has DC
 * motor, servo or stepper data; `params` gives DC motor data directly instead. Commands reach
 * the world as `world.setInput(input, value)`; `input` defaults to the joint id.
 */
export const driveSpec = z
  .object({
    motor: id.optional(),
    params: dcMotorParams.optional(),
    input: id.optional(),
    /**
     * Prismatic joints: metres of travel per motor revolution (a GT2 belt on a 20-tooth pulley
     * 0.04, a T8 lead screw 0.008, a rack on a pinion of radius r 2πr). Needed to drive one.
     */
    lead: finite.positive().max(1).optional(),
  })
  .refine((d) => d.motor ?? d.params, "A drive needs a motor part or motor params");
export type DriveSpec = z.output<typeof driveSpec>;

/**
 * A tool that leaves a mark on the world (T15.17): a pen on paper, a laser dot, a CNC cutter's
 * groove, a printer nozzle's filament. `part` is a part instance with a `tool` in its catalog
 * data; its tip is that part's snap point "tip" (or the first sensor-kind snap). The tool is on
 * while input `input` is above (or below, `on: "below"`) `threshold`; a nozzle extrudes while
 * `input` (the extruder stepper's position) increases. Without an input the tool is always on.
 */
export const toolSpec = z.object({
  part: id,
  input: id.optional(),
  threshold: finite.default(0.1),
  on: z.enum(["above", "below"]).default("above"),
  /** Overrides the catalog's reach, m (a laser pointer dots a wall metres away). */
  range: finite.positive().max(20).optional(),
});
export type ToolSpec = z.output<typeof toolSpec>;

/**
 * A conveyor belt (R9): part instance `part` (a catalog part with `belt` data) whose belt
 * surface is driven by the DC motor of `drive` through its roller; positive input runs the
 * belt toward the part's +x.
 */
export const beltSpec = z.object({ part: id, drive: driveSpec });
export type BeltSpec = z.output<typeof beltSpec>;

/**
 * A ball launcher (R10): part instance `part` (catalog `launcher` data) with `balls` balls in
 * its magazine. The flywheels run from DC motor input `flywheel` (duty −1…1); a ball leaves
 * each time input `trigger` rises above `threshold` (a feed servo's pulse, µs, or a duty).
 */
export const launcherSpec = z.object({
  part: id,
  flywheel: id,
  trigger: id,
  threshold: finite.default(1500),
  balls: z.number().int().min(1).max(16).default(5),
});
export type LauncherSpec = z.output<typeof launcherSpec>;

/**
 * A control surface (aileron, elevator, rudder, elevon) on a wing, moved by a servo (T15.22).
 * The servo's angle off its centre, times `ratio` (the horn and linkage) and `sign`, is the
 * surface's deflection δ (positive trailing edge down, or to the left for a fin), clamped to the
 * surface's travel. It changes the angle of attack of the strips of `wing` it sits behind
 * (packages/world forces/wing.ts). The surface stays a fixed part of its body: the world does
 * not move its mesh.
 */
export const controlSurfaceSpec = z.object({
  /** The surface part instance (catalog `surface` data). */
  part: id,
  /** The wing, tailplane or fin part instance it is hinged to (catalog `wing` data). */
  wing: id,
  /** The servo part instance that moves it (its circuit link names the world input). */
  servo: id,
  sign: z.union([z.literal(1), z.literal(-1)]).default(1),
  ratio: finite.positive().max(5).default(1),
});
export type ControlSurfaceSpec = z.output<typeof controlSurfaceSpec>;

/**
 * A helicopter rotor (T15.22): a rotor head part spun by a brushless motor through a gear
 * (`motor`, its circuit link is the ESC) or by another head (`from`, a tail rotor on the torque
 * tube). Blade pitch comes from servos: each servo's angle off centre (degrees) adds
 * `collective`, `roll` and `pitch` degrees of blade pitch (a swashplate's mixing, written out).
 * Roll is the disc tilting right side down, pitch nose up. `ccw`: the rotor turns
 * counter-clockwise seen from its thrust side, so the body is twisted clockwise.
 */
export const rotorHeadSpec = z
  .object({
    part: id,
    motor: id.optional(),
    from: id.optional(),
    /** Rotor turns per motor (or driving head) turn: 13/150 on a 450 heli's main gear. */
    gear: finite.positive().max(100),
    servos: z
      .array(
        z.object({
          servo: id,
          collective: finite.min(-5).max(5).default(0),
          roll: finite.min(-5).max(5).default(0),
          pitch: finite.min(-5).max(5).default(0),
        }),
      )
      .max(4)
      .default([]),
    ccw: z.boolean().default(false),
  })
  .refine((h) => h.motor ?? h.from, "A rotor head needs a motor or a driving head");
export type RotorHeadSpec = z.output<typeof rotorHeadSpec>;

/**
 * A suction cup held by a fan (X1 wall climber): part instance `part` (catalog `suction` data, a
 * foam skirt) pulls itself onto the surface under its seal while the fan of input `input` (an
 * ESC throttle 0–1) runs. See packages/world forces/suction.ts.
 */
export const suctionSpec = z.object({ part: id, input: id });
export type SuctionSpec = z.output<typeof suctionSpec>;

/**
 * Friction wheels clamped on a vertical cable (X2 cable climber): the body carrying clamp part
 * `part` (catalog `cable` data) rides on a cable along world +y through the spawn point, driven
 * by `wheels` wheels, each turned by a copy of the DC motor of `drive`. See packages/world
 * forces/cable.ts.
 */
export const cableSpec = z.object({
  part: id,
  drive: driveSpec,
  wheels: z.number().int().min(1).max(4).default(2),
});
export type CableSpec = z.output<typeof cableSpec>;

/** One phase of a scripted muscle: activation `level` (0–1) reached over `rampMs`, held `ms`. */
export const musclePhase = z.object({
  ms: z.number().int().positive().max(600_000),
  level: finite.min(0).max(1),
  rampMs: z.number().int().min(0).max(10_000).default(200),
});

/**
 * A wearer's muscle (X5, X6): its activation follows `script` (looping) and feeds EMG sensors
 * that name it. With `joint` it is a human arm (forces/humanArm.ts): the muscle turns that
 * revolute joint with activation × `maxTorque` (N·m, about the joint axis), and the joint has
 * the passive damping of a relaxed elbow (`damping`, N·m·s/rad).
 */
export const muscleSpec = z.object({
  id,
  script: z.array(musclePhase).min(1).max(32),
  loop: z.boolean().default(false),
  joint: id.optional(),
  maxTorque: finite.min(0).max(200).default(0),
  damping: finite.min(0).max(50).default(0.2),
});
export type MuscleSpec = z.output<typeof muscleSpec>;

export const JOINT_TYPES = ["revolute", "prismatic", "ball", "fixed"] as const;

export const jointSpec = z.object({
  id,
  type: z.enum(JOINT_TYPES),
  parent: id,
  child: id,
  /** The joint point in the robot frame at rest. */
  anchor: vec3,
  /** Rotation axis (revolute) or slide direction (prismatic) in the robot frame. */
  axis: vec3.default([0, 0, 1]),
  /** Travel limits: degrees for revolute, metres for prismatic. */
  limits: z.tuple([finite, finite]).optional(),
  drive: driveSpec.optional(),
  /**
   * A prismatic joint as a suspension strut: a spring (N/m) and damper (N·s/m) that pull the
   * child back to its rest position, as a coil-over shock does.
   */
  spring: z
    .object({ stiffness: finite.positive().max(1e6), damping: finite.min(0).max(1e5) })
    .optional(),
  /**
   * A servo-driven steering knuckle linked to the other front wheel by Ackermann geometry. The
   * servo sets the steering angle δ of an imaginary centre wheel (the bicycle model, servo
   * angle − range/2, positive turns left); this wheel turns to atan(L·tan δ / (L + z·tan δ)),
   * with L the wheelbase and z the joint anchor's offset to the right of the centre line, so
   * both front wheels roll around the same turning centre. δ is clamped to ±maxSteer degrees.
   */
  ackermann: z
    .object({
      wheelbase: finite.positive().max(10),
      maxSteer: finite.positive().max(60).default(30),
    })
    .optional(),
  /**
   * Closes a kinematic loop (a linkage such as a Jansen leg or a four-bar): the child already
   * hangs from another joint, and this one pins it to a second body as well. Rapier solves
   * every joint as an impulse constraint, so loops need nothing else.
   */
  loop: z.boolean().optional(),
  /**
   * A latch that lets go: the joint is removed for good once world input `input` (a servo pulse
   * in µs, for example) goes above `above`. A delivery drone's parcel hangs on one.
   */
  release: z.object({ input: id, above: finite }).optional(),
  /**
   * A sail sheet on an undriven revolute joint (a boom on its mast): the winch servo `winch`
   * (a part instance with servo data), commanded by input `input` (default the joint id), lets
   * the boom swing out to at most `maxDeg` either side. The wind sets where it sits inside
   * that range, as a rope can pull but not push (packages/world marine.ts).
   */
  sheet: z
    .object({ winch: id, input: id.optional(), maxDeg: finite.min(1).max(180).default(85) })
    .optional(),
});
export type JointSpec = z.output<typeof jointSpec>;

export const robotSpec = z
  .object({
    version: z.literal(ROBOT_SPEC_VERSION),
    name: z.string().max(100).optional(),
    /** The first body is the root (the chassis or frame). */
    bodies: z.array(bodySpec).min(1).max(64),
    // 128: a Jansen walker's eight closed-loop legs need 73.
    joints: z.array(jointSpec).max(128).default([]),
    /**
     * The root body is bolted to the floor (arms, plotters, CNC machines, conveyors). It still
     * rests on the floor at the spawn point, but nothing can move it.
     */
    fixed: z.boolean().default(false),
    tools: z.array(toolSpec).max(8).default([]),
    belts: z.array(beltSpec).max(4).default([]),
    launchers: z.array(launcherSpec).max(2).default([]),
    suction: z.array(suctionSpec).max(4).default([]),
    cables: z.array(cableSpec).max(2).default([]),
    muscles: z.array(muscleSpec).max(8).default([]),
    /** Sensors fed from the world (T15.3). */
    sensors: z.array(sensorMount).max(32).default([]),
    /**
     * A rocker-bogie differential: two free revolute joints (the left and right rockers, same
     * axis) whose angles the world holds equal and opposite, so the body pitches by their
     * average (packages/world forces/differential.ts).
     */
    differential: z.object({ left: id, right: id }).optional(),
    /** Control surfaces and helicopter rotors (T15.22, packages/world aero.ts). */
    aero: z
      .object({
        surfaces: z.array(controlSurfaceSpec).max(16).default([]),
        rotorHeads: z.array(rotorHeadSpec).max(4).default([]),
      })
      .optional(),
    /**
     * The pack that feeds every motor: a part instance with battery data, or params directly.
     * Without one, motors see their rated voltage (a bench supply).
     */
    battery: z
      .object({ part: id.optional(), params: batteryParams.optional() })
      .refine((b) => b.part ?? b.params, "Give a battery part or battery params")
      .optional(),
  })
  .superRefine((r, ctx) => {
    const bodies = new Set<string>();
    const parts = new Map<string, string>(); // instance id → catalog id
    r.bodies.forEach((b, i) => {
      if (bodies.has(b.id))
        ctx.addIssue({
          code: "custom",
          path: ["bodies", i, "id"],
          message: `Duplicate body id "${b.id}"`,
        });
      bodies.add(b.id);
      b.parts.forEach((p, j) => {
        const path = ["bodies", i, "parts", j];
        if (parts.has(p.id))
          ctx.addIssue({
            code: "custom",
            path: [...path, "id"],
            message: `Duplicate part id "${p.id}"`,
          });
        parts.set(p.id, p.part);
        if (!MECH_PARTS[p.part])
          ctx.addIssue({
            code: "custom",
            path: [...path, "part"],
            message: `Unknown part "${p.part}"`,
          });
      });
    });
    const snaps = (instance: string) =>
      new Set(MECH_PARTS[parts.get(instance) ?? ""]?.snaps.map((s) => s.id) ?? []);
    r.bodies.forEach((b, i) =>
      b.parts.forEach((p, j) => {
        const m = p.mount;
        if (!m || !MECH_PARTS[p.part]) return;
        const path = ["bodies", i, "parts", j, "mount"];
        if (!parts.has(m.to))
          ctx.addIssue({
            code: "custom",
            path: [...path, "to"],
            message: `Mounted on unknown part "${m.to}"`,
          });
        else if (!snaps(m.to).has(m.onto))
          ctx.addIssue({
            code: "custom",
            path: [...path, "onto"],
            message: `"${m.to}" has no snap point "${m.onto}"`,
          });
        if (!snaps(p.id).has(m.snap))
          ctx.addIssue({
            code: "custom",
            path: [...path, "snap"],
            message: `"${p.part}" has no snap point "${m.snap}"`,
          });
      }),
    );
    // A mount chain that loops back cannot be placed; refuse it here, not when the world builds.
    const mountTo = new Map<string, string>();
    for (const b of r.bodies) for (const p of b.parts) if (p.mount) mountTo.set(p.id, p.mount.to);
    for (const start of mountTo.keys()) {
      const seen = new Set<string>();
      for (let cur: string | undefined = start; cur !== undefined; cur = mountTo.get(cur)) {
        if (seen.has(cur)) {
          if (cur === start)
            ctx.addIssue({
              code: "custom",
              path: ["bodies"],
              message: `Mount cycle through part "${start}"`,
            });
          break;
        }
        seen.add(cur);
      }
    }
    const joined = new Set<string>();
    r.joints.forEach((j, i) => {
      const path = ["joints", i];
      for (const end of ["parent", "child"] as const)
        if (!bodies.has(j[end]))
          ctx.addIssue({
            code: "custom",
            path: [...path, end],
            message: `Unknown body "${j[end]}"`,
          });
      if (j.parent === j.child)
        ctx.addIssue({
          code: "custom",
          path: [...path, "child"],
          message: "A joint needs two different bodies",
        });
      if (!j.loop && joined.has(j.child))
        ctx.addIssue({
          code: "custom",
          path: [...path, "child"],
          message: `Body "${j.child}" already has a parent joint`,
        });
      if (!j.loop) joined.add(j.child);
      if (j.child === r.bodies[0]?.id)
        ctx.addIssue({
          code: "custom",
          path: [...path, "child"],
          message: "The root body cannot be a joint child",
        });
      if ((j.type === "revolute" || j.type === "prismatic") && Math.hypot(...j.axis) < 1e-9)
        ctx.addIssue({
          code: "custom",
          path: [...path, "axis"],
          message: "The joint axis must not be zero",
        });
      if (j.limits && j.limits[0] > j.limits[1])
        ctx.addIssue({
          code: "custom",
          path: [...path, "limits"],
          message: "Limits must be [min, max]",
        });
      const motor = j.drive?.motor;
      if (motor !== undefined) {
        const def = MECH_PARTS[parts.get(motor) ?? ""];
        if (!def)
          ctx.addIssue({
            code: "custom",
            path: [...path, "drive", "motor"],
            message: `Unknown motor part "${motor}"`,
          });
        else if (!def.motor && !def.servo && !def.stepper)
          ctx.addIssue({
            code: "custom",
            path: [...path, "drive", "motor"],
            message: `"${def.id}" is not a motor, servo or stepper`,
          });
      }
      if (j.spring && j.type !== "prismatic")
        ctx.addIssue({
          code: "custom",
          path: [...path, "spring"],
          message: "Only prismatic joints can have a spring",
        });
      if (j.ackermann && !MECH_PARTS[parts.get(j.drive?.motor ?? "") ?? ""]?.servo)
        ctx.addIssue({
          code: "custom",
          path: [...path, "ackermann"],
          message: "Ackermann steering needs a servo drive",
        });
      if (j.drive && j.type !== "revolute" && j.type !== "prismatic")
        ctx.addIssue({
          code: "custom",
          path: [...path, "drive"],
          message: "Only revolute and prismatic joints can be driven",
        });
      if (j.drive && j.type === "prismatic") {
        const def = MECH_PARTS[parts.get(j.drive.motor ?? "") ?? ""];
        if (!def?.servo && !def?.stepper)
          ctx.addIssue({
            code: "custom",
            path: [...path, "drive", "motor"],
            message: "A prismatic joint is driven by a servo or stepper part",
          });
        if (j.drive.lead === undefined)
          ctx.addIssue({
            code: "custom",
            path: [...path, "drive", "lead"],
            message: "A driven prismatic joint needs a lead (m per revolution)",
          });
      }
    });
    const partWith = (list: { part: string }[], key: "tool" | "belt" | "launcher", name: string) =>
      list.forEach((t, i) => {
        const def = MECH_PARTS[parts.get(t.part) ?? ""];
        if (!def?.[key])
          ctx.addIssue({
            code: "custom",
            path: [`${name}s`, i, "part"],
            message: `"${t.part}" is not a ${name} part`,
          });
      });
    partWith(r.tools, "tool", "tool");
    const hasPart = (pid: string, key: "surface" | "wing" | "servo" | "rotorHead" | "brushless") =>
      !!MECH_PARTS[parts.get(pid) ?? ""]?.[key];
    r.aero?.surfaces.forEach((c, i) => {
      for (const [k, key] of [
        ["part", "surface"],
        ["wing", "wing"],
        ["servo", "servo"],
      ] as const)
        if (!hasPart(c[k], key))
          ctx.addIssue({
            code: "custom",
            path: ["aero", "surfaces", i, k],
            message: `"${c[k]}" is not a ${key} part`,
          });
    });
    r.aero?.rotorHeads.forEach((h, i) => {
      const bad = (k: string, message: string) =>
        ctx.addIssue({ code: "custom", path: ["aero", "rotorHeads", i, k], message });
      if (!hasPart(h.part, "rotorHead")) bad("part", `"${h.part}" is not a rotor head part`);
      if (h.motor && !hasPart(h.motor, "brushless"))
        bad("motor", `"${h.motor}" is not a brushless motor`);
      if (h.from && !r.aero!.rotorHeads.some((o) => o.part === h.from && o !== h))
        bad("from", `"${h.from}" is not another rotor head`);
      h.servos.forEach((s, j) => {
        if (!hasPart(s.servo, "servo"))
          ctx.addIssue({
            code: "custom",
            path: ["aero", "rotorHeads", i, "servos", j, "servo"],
            message: `"${s.servo}" is not a servo part`,
          });
      });
    });
    partWith(r.belts, "belt", "belt");
    partWith(r.launchers, "launcher", "launcher");
    r.suction.forEach((t, i) => {
      if (!MECH_PARTS[parts.get(t.part) ?? ""]?.suction)
        ctx.addIssue({
          code: "custom",
          path: ["suction", i, "part"],
          message: `"${t.part}" is not a suction part`,
        });
    });
    r.cables.forEach((c, i) => {
      if (!MECH_PARTS[parts.get(c.part) ?? ""]?.cable)
        ctx.addIssue({
          code: "custom",
          path: ["cables", i, "part"],
          message: `"${c.part}" is not a cable clamp part`,
        });
      const m = c.drive.motor;
      if (m !== undefined && !MECH_PARTS[parts.get(m) ?? ""]?.motor)
        ctx.addIssue({
          code: "custom",
          path: ["cables", i, "drive", "motor"],
          message: `"${m}" is not a DC motor part`,
        });
    });
    const muscles = new Set(r.muscles.map((m) => m.id));
    r.muscles.forEach((m, i) => {
      const j = m.joint === undefined ? undefined : r.joints.find((x) => x.id === m.joint);
      if (m.joint !== undefined && j?.type !== "revolute")
        ctx.addIssue({
          code: "custom",
          path: ["muscles", i, "joint"],
          message: `"${m.joint}" must be a revolute joint`,
        });
    });
    r.sensors.forEach((m, i) => {
      if (m.kind === "emg" && (m.muscle === undefined || !muscles.has(m.muscle)))
        ctx.addIssue({
          code: "custom",
          path: ["sensors", i, "muscle"],
          message: "An EMG sensor needs the id of one of the robot's muscles",
        });
    });
    r.belts.forEach((b, i) => {
      const m = b.drive.motor;
      if (m !== undefined && !MECH_PARTS[parts.get(m) ?? ""]?.motor)
        ctx.addIssue({
          code: "custom",
          path: ["belts", i, "drive", "motor"],
          message: `"${m}" is not a DC motor part`,
        });
    });
    r.joints.forEach((j, i) => {
      if (!j.sheet) return;
      const def = MECH_PARTS[parts.get(j.sheet.winch) ?? ""];
      if (j.type !== "revolute" || j.drive)
        ctx.addIssue({
          code: "custom",
          path: ["joints", i, "sheet"],
          message: "A sheet needs an undriven revolute joint",
        });
      if (!def?.servo)
        ctx.addIssue({
          code: "custom",
          path: ["joints", i, "sheet", "winch"],
          message: `"${j.sheet.winch}" is not a servo or winch part`,
        });
    });
    r.sensors.forEach((m, i) => {
      if (m.body !== undefined && !bodies.has(m.body))
        ctx.addIssue({
          code: "custom",
          path: ["sensors", i, "body"],
          message: `Unknown body "${m.body}"`,
        });
    });
    const diff = r.differential;
    if (diff)
      for (const side of ["left", "right"] as const) {
        const j = r.joints.find((x) => x.id === diff[side]);
        if (!j || j.type !== "revolute" || j.drive)
          ctx.addIssue({
            code: "custom",
            path: ["differential", side],
            message: `"${diff[side]}" must be an undriven revolute joint`,
          });
      }
    const bp = r.battery?.part;
    if (bp !== undefined && !MECH_PARTS[parts.get(bp) ?? ""]?.battery)
      ctx.addIssue({
        code: "custom",
        path: ["battery", "part"],
        message: `"${bp}" is not a battery part`,
      });
  });
export type RobotSpec = z.output<typeof robotSpec>;
export type RobotSpecInput = z.input<typeof robotSpec>;

/** Every circuit part id the robot links to, for checking against the circuit. */
export function linkedCircuitIds(r: RobotSpecInput): string[] {
  const ids = new Set<string>();
  for (const b of r.bodies)
    for (const p of b.parts ?? [])
      for (const v of [p.link?.motor, p.link?.driver, p.link?.sensor]) if (v) ids.add(v);
  return [...ids];
}
