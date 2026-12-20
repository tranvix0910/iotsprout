import type { Vec3 } from "./math";
import { ROBOT_SPEC_VERSION, type RobotSpecInput } from "./spec";

/*
 * The special robots (T15.33, plan X1–X6), built from catalog parts. Each is the robot of one
 * /robotics page's starter project; the world's force models for them are in packages/world
 * forces/ (suction, cable, anisotropic, humanArm).
 */

type V = Vec3;

/** X1: the wheels' and caster's reach below the plate, m (axle 12.8 mm + 32.5 mm wheel). */
export const CLIMBER_BELLY = 0.0453;
/**
 * X1: the rangefinder sits at the plate's nose, this far ahead of its centre, looking back past
 * the tail (so it reads the floor at least 3 cm away, inside the VL53L0X's range), m.
 */
export const CLIMBER_NOSE = 0.1;

/**
 * X1, wall climber: the 2WD plate with JGA25 gear motors, a foam suction skirt under the plate
 * (its seal 2 mm off the wall when the wheels touch it) and a 64 mm ducted fan above it on an
 * ESC ("esc1"). A VL53L0X on a post at the nose looks back along the plate, which is down the
 * wall while the robot climbs: it reads the height of its nose above the floor. The sandbox spawns it standing on its tail against a wall (spawn pitch 90).
 */
export function wallClimber(): RobotSpecInput {
  const axle = -0.0128;
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Wall climber",
    bodies: [
      {
        id: "chassis",
        parts: [
          { id: "plate", part: "chassis-2wd" },
          { id: "motorL", part: "motor-jga25", at: [0.0515, axle, -0.04], rot: [0, 90, 0] },
          { id: "motorR", part: "motor-jga25", at: [0.0515, axle, 0.04], rot: [0, -90, 0] },
          { id: "caster", part: "caster-ball", at: [-0.075, -0.0233, 0] },
          // The seal sits 2 mm above the wheels' contact line: the gap the fan has to hold.
          { id: "skirt", part: "skirt-suction", at: [0.04, -(CLIMBER_BELLY - 0.007), 0] },
          { id: "fan", part: "fan-ducted-64", at: [0.04, 0.0265, 0] },
          { id: "pack", part: "battery-lipo-2s-1000", at: [-0.055, 0.0085, 0] },
          { id: "uno", part: "board-uno", at: [-0.055, 0.0155, 0] },
          // On a post above the fan's rim, so its beam passes over the tail.
          { id: "tofMount", part: "sensor-tof", at: [CLIMBER_NOSE, 0.06, 0.05], rot: [0, 180, 0] },
        ],
      },
      { id: "left", at: [0.0515, axle, -0.075], parts: [{ id: "wheelL", part: "wheel-65" }] },
      { id: "right", at: [0.0515, axle, 0.075], parts: [{ id: "wheelR", part: "wheel-65" }] },
    ],
    joints: [
      {
        id: "left",
        type: "revolute",
        parent: "chassis",
        child: "left",
        anchor: [0.0515, axle, -0.075],
        axis: [0, 0, -1],
        drive: { motor: "motorL", input: "l298n1:A" },
      },
      {
        id: "right",
        type: "revolute",
        parent: "chassis",
        child: "right",
        anchor: [0.0515, axle, 0.075],
        axis: [0, 0, -1],
        drive: { motor: "motorR", input: "l298n1:B" },
      },
    ],
    suction: [{ part: "skirt", input: "esc1" }],
    sensors: [
      { part: "tof1", kind: "tof", position: [CLIMBER_NOSE - 0.002, 0.06, 0.05], yaw: 180 },
    ],
    battery: { part: "pack" },
  };
}

/** X2: the limit switch's lever tip above the clamp's centre, m. */
export const CABLE_SWITCH_TOP = 0.112;

/**
 * X2, cable climber: a clamp with two spring-loaded urethane wheels on a vertical cable, an N20
 * gear motor on each wheel (both on L298N channel A), the battery and the Uno beside the clamp,
 * and a limit switch on top that touches the stop at the top of the cable.
 */
export function cableClimber(): RobotSpecInput {
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Cable climber",
    bodies: [
      {
        id: "chassis",
        parts: [
          { id: "clamp", part: "clamp-cable" },
          { id: "motorA", part: "motor-n20", at: [0.018, 0.047, 0.018], rot: [0, 0, 90] },
          { id: "motorB", part: "motor-n20", at: [-0.018, 0.047, -0.018], rot: [0, 0, 90] },
          { id: "pack", part: "battery-lipo-2s-1000", at: [0.068, 0, 0], rot: [0, 0, 90] },
          { id: "uno", part: "board-uno", at: [-0.065, 0, 0], rot: [0, 0, 90] },
        ],
        custom: [
          // The switch's bracket above the clamp, beside the cable.
          {
            shape: "box",
            size: [0.012, 0.04, 0.012],
            at: [0.04, CABLE_SWITCH_TOP - 0.02, 0],
            mass: 0.005,
            color: "#7f8c8d",
          },
        ],
      },
    ],
    cables: [{ part: "clamp", drive: { motor: "motorA", input: "l298n1:A" }, wheels: 2 }],
    sensors: [
      {
        part: "limit1",
        kind: "bumper",
        position: [0.04, CABLE_SWITCH_TOP, 0],
        size: [0.012, 0.006, 0.012],
      },
    ],
    battery: { part: "pack" },
  };
}

/** X3: the shell's radius, m. */
export const SPHERE_RADIUS = 0.06;

/**
 * X3, sphere robot: a 120 mm shell (the root body) with a pendulum drive inside on an axle along
 * the shell's z axis. The N20 motor turns the pendulum against the shell; the pendulum's weight
 * swings forward, and the shell rolls under it.
 */
export function sphereRobot(): RobotSpecInput {
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Sphere robot",
    bodies: [
      { id: "shell", parts: [{ id: "shell", part: "shell-sphere" }] },
      {
        id: "pendulum",
        parts: [
          { id: "drive", part: "pendulum-sphere-drive" },
          // Everything stays inside the 60 mm shell radius.
          { id: "motor", part: "motor-n20", at: [0, -0.02, 0], rot: [0, 90, 0] },
          { id: "pack", part: "battery-lipo-2s-1000", at: [0, -0.035, 0] },
          { id: "uno", part: "board-uno", at: [0, 0.012, 0] },
        ],
      },
    ],
    joints: [
      {
        id: "axle",
        type: "revolute",
        parent: "shell",
        child: "pendulum",
        anchor: [0, 0, 0],
        // Positive drive swings the pendulum's bottom forward (+x), so the shell rolls forward.
        axis: [0, 0, 1],
        drive: { motor: "motor", input: "l298n1:A" },
      },
    ],
    battery: { part: "pack" },
  };
}

/** X4: number of segments and their pitch, m. */
export const SNAKE_SEGMENTS = 8;
export const SNAKE_PITCH = 0.05;

/**
 * X4, snake robot: 8 segments of 50 mm in a chain, the head first (the root body, at the front,
 * +x). Between each pair an SG90 turns the joint about the vertical, from PCA9685 channels 0–6
 * (channel 0 at the head). The segments' skids slide easily lengthwise and grip sideways
 * (the anisotropic friction model).
 */
export function snakeRobot(): RobotSpecInput {
  const bodies: RobotSpecInput["bodies"] = [];
  const joints: NonNullable<RobotSpecInput["joints"]> = [];
  for (let i = 0; i < SNAKE_SEGMENTS; i++) {
    // Body i's origin is its segment's centre.
    const x = -i * SNAKE_PITCH;
    const parts: NonNullable<RobotSpecInput["bodies"][number]["parts"]> = [
      // The segment's origin is its rear hinge; it reaches 50 mm forward to the next joint.
      { id: `seg${i}`, part: "segment-snake", at: [-SNAKE_PITCH / 2, 0, 0] },
    ];
    // Each segment but the last holds the servo of the joint at its rear.
    if (i < SNAKE_SEGMENTS - 1)
      parts.push({ id: `servo${i}`, part: "servo-sg90", at: [-0.012, 0.004, 0] });
    if (i === 0)
      parts.push({ id: "pca", part: "driver-pca9685", at: [0, 0.015, 0], rot: [0, 90, 0] });
    if (i === 2) parts.push({ id: "uno", part: "board-uno", at: [0, 0.015, 0], rot: [0, 90, 0] });
    if (i === 4) parts.push({ id: "pack", part: "battery-lipo-2s-1000", at: [0, 0.022, 0] });
    bodies.push({ id: i === 0 ? "head" : `s${i}`, at: [x, 0, 0], parts });
    if (i > 0)
      joints.push({
        id: `j${i - 1}`,
        type: "revolute",
        parent: i === 1 ? "head" : `s${i - 1}`,
        child: `s${i}`,
        // The hinge halfway between the two segments' centres.
        anchor: [x + SNAKE_PITCH / 2, 0, 0],
        axis: [0, 1, 0],
        drive: { motor: `servo${i - 1}`, input: `pca1:${i - 1}` },
      });
  }
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Snake robot",
    bodies,
    joints,
    battery: { part: "pack" },
  };
}

/** X5: the elbow's height above the floor, the hand's load, kg, and its distance from the elbow. */
export const EXO = { elbowY: 0.5, load: 2, loadArm: 0.29, maxTorque: 6.5 };
/** X5: the servo angle (DS3218, 270°) with the forearm hanging down, and with it level. */
export const EXO_DOWN = 135;
export const EXO_LEVEL = 225;

/**
 * X5, exoskeleton arm assist: a stand holds the wearer's upper arm still (the root, bolted to the
 * floor) with the elbow 0.5 m up. The forearm and hand (the anthropometric arm-forearm part)
 * hang straight down from the elbow at rest, holding a 2 kg dumbbell; the elbow is a revolute
 * joint about z, so positive angles lift the hand forward (+x) and up. The wearer's biceps
 * (muscle "biceps", up to 6.5 N·m) cannot hold the load level on its own: gravity's torque there
 * is about 7.6 N·m. A DS3218 servo on the cuff turns the same joint and adds up to 1.86 N·m, and an
 * EMG sensor on the upper arm reads the biceps. The servo is centred (135°) with the arm down,
 * and at 225° the forearm is level.
 */
export function exoArm(): RobotSpecInput {
  const e: V = [0, EXO.elbowY, 0];
  const down: V = [0, 0, -90];
  const bar = (z: number, mass: number, r: number, h: number) => ({
    shape: "cylinder" as const,
    radius: r,
    height: h,
    at: [0.012, -EXO.loadArm, z] as V,
    rot: [90, 0, 0] as V,
    mass,
    color: "#2d3436",
  });
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Exoskeleton arm assist",
    fixed: true,
    bodies: [
      {
        id: "stand",
        parts: [
          { id: "upperCuff", part: "cuff-exo", at: [0, EXO.elbowY + 0.09, 0], rot: [0, 0, 90] },
          { id: "emgPad", part: "sensor-emg", at: [-0.047, EXO.elbowY + 0.12, 0] },
          {
            id: "servo",
            part: "servo-ds3218",
            at: [0, EXO.elbowY, 0.055],
            rot: [90, 0, 0],
            link: { motor: "servo1" },
          },
          { id: "uno", part: "board-uno", at: [-0.12, 0.018, 0.08] },
        ],
        custom: [
          {
            shape: "box",
            size: [0.3, 0.012, 0.3],
            at: [-0.08, 0.006, 0],
            mass: 2,
            color: "#57534e",
          },
          {
            shape: "box",
            size: [0.03, EXO.elbowY + 0.2, 0.03],
            at: [-0.08, (EXO.elbowY + 0.2) / 2 + 0.012, -0.08],
            mass: 0.6,
            color: "#7f8c8d",
          },
          // The upper arm, from the shoulder down to the elbow.
          {
            shape: "capsule",
            radius: 0.04,
            height: 0.22,
            at: [0, EXO.elbowY + 0.15, 0],
            mass: 0,
            color: "#f0c8a0",
          },
        ],
      },
      {
        id: "forearm",
        at: e,
        parts: [
          { id: "arm", part: "arm-forearm", rot: down },
          { id: "cuff", part: "cuff-exo", at: [0, -0.12, 0], rot: down },
        ],
        custom: [
          bar(0, 0.2, 0.012, 0.12),
          bar(-0.06, 0.9, 0.035, 0.025),
          bar(0.06, 0.9, 0.035, 0.025),
        ],
      },
    ],
    joints: [
      {
        id: "elbow",
        type: "revolute",
        parent: "stand",
        child: "forearm",
        anchor: e,
        axis: [0, 0, 1],
        drive: { motor: "servo", input: "servo1" },
      },
    ],
    muscles: [
      {
        id: "biceps",
        joint: "elbow",
        maxTorque: EXO.maxTorque,
        // Relaxed for 1.5 s, then the wearer lifts for 6 s, then lets the arm down.
        script: [
          { ms: 1500, level: 0.05, rampMs: 0 },
          { ms: 6000, level: 1, rampMs: 400 },
          { ms: 60_000, level: 0.05, rampMs: 600 },
        ],
      },
    ],
    sensors: [{ part: "emg1", kind: "emg", muscle: "biceps" }],
  };
}

export const FINGERS = ["thumb", "index", "middle", "ring", "little"] as const;
/** X6: the palm's top above the floor, m. */
export const HAND = { palmY: 0.2, heelX: -0.006, ballR: 0.025 };

/**
 * X6, EMG prosthetic hand: a palm facing up on a stand (bolted down), five two-segment fingers
 * hinged at its front edge, each curled by an SG90 on D3, D5, D6, D9 and D10 (thumb to little
 * finger); positive joint angles curl a finger up and back over the palm. An FSR on the index
 * fingertip reads the grip, and an EMG sensor on the forearm reads the wearer's muscle
 * ("flexor"), whose script contracts it after 1 s.
 */
export function prostheticHand(): RobotSpecInput {
  const y = HAND.palmY;
  const bodies: RobotSpecInput["bodies"] = [
    {
      id: "stand",
      parts: [
        { id: "palm", part: "palm-hand", at: [0, y - 0.0125, 0] },
        { id: "emgPad", part: "sensor-emg", at: [-0.1, y - 0.02, 0.045], rot: [90, 0, 0] },
        { id: "uno", part: "board-uno", at: [-0.12, 0.006, 0.08] },
        ...FINGERS.map((f, i) => ({
          id: `servo-${f}`,
          part: "servo-sg90",
          at: [-0.03, y - 0.035, -0.03 + i * 0.015] as V,
          rot: [90, 0, 0] as V,
          link: { motor: `servo${i + 1}` },
        })),
      ],
      custom: [
        {
          shape: "box",
          size: [0.2, 0.012, 0.2],
          at: [-0.05, 0.006, 0],
          mass: 1.5,
          color: "#57534e",
        },
        {
          shape: "box",
          size: [0.03, y - 0.04, 0.03],
          at: [-0.06, (y - 0.04) / 2 + 0.012, 0],
          mass: 0.3,
          color: "#7f8c8d",
        },
        // The wrist and forearm socket behind the palm.
        {
          shape: "cylinder",
          radius: 0.035,
          height: 0.12,
          at: [-0.105, y - 0.0125, 0],
          rot: [0, 0, 90],
          mass: 0.15,
          color: "#d5d8dc",
        },
        // The heel of the palm: a pad the fingers squeeze the ball against, and rims at the
        // sides that keep it from rolling off.
        {
          shape: "box",
          size: [0.006, 0.03, 0.08],
          at: [HAND.heelX - 0.003, y + 0.015, 0],
          mass: 0.005,
          color: "#f0f0f0",
        },
        {
          shape: "box",
          size: [0.09, 0.008, 0.006],
          at: [0, y + 0.004, -0.043],
          mass: 0.003,
          color: "#f0f0f0",
        },
        {
          shape: "box",
          size: [0.09, 0.008, 0.006],
          at: [0, y + 0.004, 0.043],
          mass: 0.003,
          color: "#f0f0f0",
        },
      ],
    },
  ];
  const joints: NonNullable<RobotSpecInput["joints"]> = [];
  FINGERS.forEach((f, i) => {
    const z = -0.03 + i * 0.015;
    const base: V = [0.045, y, z];
    bodies.push({
      id: f,
      at: base,
      parts: [
        { id: `${f}1`, part: "finger-segment" },
        // The distal segment, bent 40° toward the palm.
        { id: `${f}2`, part: "finger-segment", at: [0.025, 0, 0], rot: [0, 0, 40] },
      ],
    });
    joints.push({
      id: f,
      type: "revolute",
      parent: "stand",
      child: f,
      anchor: base,
      axis: [0, 0, 1],
      drive: { motor: `servo-${f}`, input: `servo${i + 1}` },
    });
  });
  return {
    version: ROBOT_SPEC_VERSION,
    name: "EMG prosthetic hand",
    fixed: true,
    bodies,
    joints,
    muscles: [
      {
        id: "flexor",
        script: [
          { ms: 1000, level: 0.05, rampMs: 0 },
          { ms: 60_000, level: 0.8, rampMs: 300 },
        ],
      },
    ],
    sensors: [
      { part: "emg1", kind: "emg", muscle: "flexor" },
      { part: "fsr1", kind: "fsr", body: "index" },
    ],
  };
}
