import { ROBOT_SPEC_VERSION, type RobotSpecInput } from "./spec";

/*
 * Arms and fixed robots (plan 3.4, T15.17), bolted to the floor (`fixed: true`):
 *
 * - R1 pan-tilt: two SG90, a laser on top (always on) that dots the first surface it points at.
 * - R2 2-DOF arm: shoulder and elbow in a vertical plane, a pointer at the tip.
 * - R3 5-servo arm: base yaw, shoulder, elbow, wrist pitch and a parallel gripper.
 * - R4 SCARA: shoulder and elbow about vertical axes, a lead-screw Z axis and the gripper.
 * - R13 the R3 arm over a chessboard (sandbox only; see the chess world).
 *
 * Servo joints follow the legged robots' rule: Servo.h's write(90) holds the rest pose drawn
 * here, and write(a) turns the joint by (a − 90)° about its axis (right-hand rule). Positive
 * about +z lifts a link pointing along +x; positive about +y turns +x toward −z.
 * Servos are on board pins; each joint's drive input is the servo part on the canvas
 * ("servo1"…), in the order of each builder's comment.
 */

type V = [number, number, number];

const box = (size: V, at: V, color: string, mass: number) => ({
  shape: "box" as const,
  size,
  at,
  color,
  mass,
});

/** Aluminium (2700 kg/m³) box of the given size, for brackets and plates. */
const alu = (size: V, at: V, color = "#b8bec6") =>
  box(size, at, color, 2700 * size[0] * size[1] * size[2]);

/**
 * The parallel gripper (R3, R4, R13): a palm with an SG90 and two jaws on racks. The pinion
 * moves each jaw 100 mm per servo turn (0.28 mm per degree), so the SG90's 0.18 N·m stall
 * torque squeezes with at most F = T·2π/lead ≈ 11 N, about what a hobby claw grips with.
 * write(90) leaves the pads 40 mm apart; a 25 mm cube is touched at write(117) and held
 * firmly at write(130). Both jaws listen to the same servo, mirrored.
 */
export const GRIPPER = {
  /** Distance from the palm's top (the wrist joint end) down to the jaws' centre, m. */
  reach: 0.04,
  /** Inner gap between the jaw pads with the servo at 90°, m. */
  openGap: 0.04,
  /** Jaw travel per servo turn, m. */
  lead: 0.1,
  /** Servo angles that open the jaws and hold a 25 mm cube. */
  open: 90,
  closed: 130,
} as const;

function gripper(palm: V, servo: string, prefix = "") {
  // The palm block: 10 mm below the wrist end; jaws hang 30 mm below that.
  const [x, y, z] = palm;
  const jawY = y - GRIPPER.reach;
  const half = GRIPPER.openGap / 2 + 0.004; // jaw centre: pad face + half the jaw and pad
  const bodies = [
    {
      id: `${prefix}palm`,
      at: palm,
      parts: [
        {
          id: `${prefix}grip-servo`,
          part: "servo-sg90",
          at: [0, -0.012, 0] as V,
          rot: [90, 0, 0] as V,
          link: { motor: servo },
        },
      ],
      custom: [alu([0.03, 0.006, 0.06], [0, -0.003, 0])],
    },
    {
      id: `${prefix}jaw-l`,
      at: [x, jawY, z - half] as V,
      parts: [{ id: `${prefix}jaw-l`, part: "gripper-jaw" }],
    },
    {
      id: `${prefix}jaw-r`,
      at: [x, jawY, z + half] as V,
      parts: [{ id: `${prefix}jaw-r`, part: "gripper-jaw", rot: [0, 180, 0] as V }],
    },
  ];
  const jaw = (side: "l" | "r", dir: number) => ({
    id: `${prefix}jaw-${side}`,
    type: "prismatic" as const,
    parent: `${prefix}palm`,
    child: `${prefix}jaw-${side}`,
    anchor: [x, jawY, z + dir * -half] as V,
    // Positive travel closes the jaw (toward the centre line).
    axis: [0, 0, dir] as V,
    limits: [-0.002, 0.016] as [number, number],
    drive: { motor: `${prefix}grip-servo`, input: servo, lead: GRIPPER.lead },
  });
  return { bodies, joints: [jaw("l", 1), jaw("r", -1)] };
}

/** R3 link lengths, m: shoulder height above the floor, upper arm, forearm, wrist to palm. */
export const ARM5 = {
  shoulderY: 0.07,
  upper: 0.12,
  fore: 0.12,
  wrist: 0.03,
} as const;

/**
 * R3: a 5-servo desktop arm. Servos: servo1 base yaw (MG996R, about +y), servo2 shoulder and
 * servo3 elbow (MG996R, about +z), servo4 wrist pitch (SG90, about +z), servo5 the gripper.
 * Rest pose: upper arm straight up, forearm forward along +x, gripper pointing down.
 * The jaws' centre is then at x = fore, y = shoulderY + upper − wrist − GRIPPER.reach.
 */
export function gripperArm(): RobotSpecInput {
  const { shoulderY: sy, upper, fore, wrist } = ARM5;
  const S: V = [0, sy, 0];
  const E: V = [0, sy + upper, 0];
  const W: V = [fore, sy + upper, 0];
  const P: V = [fore, sy + upper - wrist, 0];
  const g = gripper(P, "servo5");
  return {
    version: ROBOT_SPEC_VERSION,
    name: "5-servo arm with gripper",
    fixed: true,
    bodies: [
      {
        id: "base",
        parts: [
          { id: "base", part: "base-turntable", at: [0, 0.01, 0] },
          // The base servo stands inside the turntable, its horn under the turret plate.
          {
            id: "yaw-servo",
            part: "servo-mg996r",
            at: [-0.0102, 0.0212, 0],
            link: { motor: "servo1" },
          },
          { id: "uno", part: "board-uno", at: [-0.09, 0.002, 0] },
        ],
      },
      {
        id: "turret",
        at: [0, 0.045, 0],
        parts: [
          {
            id: "shoulder-servo",
            part: "servo-mg996r",
            at: [0, sy - 0.045, -0.022],
            rot: [90, 0, 0],
            link: { motor: "servo2" },
          },
        ],
        custom: [
          alu([0.06, 0.006, 0.06], [0, 0, 0], "#2c3e50"),
          alu([0.04, 0.035, 0.004], [0, 0.0175, 0.012]),
        ],
      },
      {
        id: "upper",
        at: S,
        parts: [
          { id: "upper-link", part: "link-120", rot: [0, 0, 90] },
          {
            id: "elbow-servo",
            part: "servo-mg996r",
            at: [0, upper, -0.02],
            rot: [90, 0, 0],
            link: { motor: "servo3" },
          },
        ],
      },
      {
        id: "fore",
        at: E,
        parts: [
          { id: "fore-link", part: "link-120" },
          {
            id: "wrist-servo",
            part: "servo-sg90",
            at: [fore, 0, -0.012],
            rot: [90, 0, 0],
            link: { motor: "servo4" },
          },
        ],
      },
      { id: "wrist", at: W, custom: [alu([0.012, wrist, 0.004], [0, -wrist / 2, 0])] },
      ...g.bodies,
    ],
    joints: [
      {
        id: "yaw",
        type: "revolute",
        parent: "base",
        child: "turret",
        anchor: [0, 0.045, 0],
        axis: [0, 1, 0],
        limits: [-90, 90],
        drive: { motor: "yaw-servo", input: "servo1" },
      },
      {
        id: "shoulder",
        type: "revolute",
        parent: "turret",
        child: "upper",
        anchor: S,
        axis: [0, 0, 1],
        limits: [-90, 90],
        drive: { motor: "shoulder-servo", input: "servo2" },
      },
      {
        id: "elbow",
        type: "revolute",
        parent: "upper",
        child: "fore",
        anchor: E,
        axis: [0, 0, 1],
        limits: [-90, 90],
        drive: { motor: "elbow-servo", input: "servo3" },
      },
      {
        id: "wrist",
        type: "revolute",
        parent: "fore",
        child: "wrist",
        anchor: W,
        axis: [0, 0, 1],
        limits: [-90, 90],
        drive: { motor: "wrist-servo", input: "servo4" },
      },
      { id: "palm", type: "fixed", parent: "wrist", child: "palm", anchor: P },
      ...g.joints,
    ],
  };
}

/** R2 link lengths, m: shoulder height, upper arm and forearm (to the pointer tip). */
export const ARM2 = { shoulderY: 0.06, upper: 0.12, fore: 0.1 } as const;

/**
 * R2: a 2-DOF planar arm in the x-y plane. servo1 shoulder (MG996R), servo2 elbow (SG90), both
 * about +z. Rest pose: upper arm up, forearm forward, so the tip is at (fore, shoulderY + upper).
 * A red pointer ball marks the tip (part "tip", a pen holder's tip snap is not needed).
 */
export function planarArm(): RobotSpecInput {
  const { shoulderY: sy, upper, fore } = ARM2;
  const S: V = [0, sy, 0];
  const E: V = [0, sy + upper, 0];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "2-DOF planar arm",
    fixed: true,
    bodies: [
      {
        id: "base",
        parts: [
          {
            id: "shoulder-servo",
            part: "servo-mg996r",
            at: [0, sy - 0.0234, -0.022],
            rot: [90, 0, 0],
            link: { motor: "servo1" },
          },
          { id: "uno", part: "board-uno", at: [-0.1, 0.002, 0] },
        ],
        custom: [
          alu([0.1, 0.008, 0.08], [0, 0.004, 0], "#2c3e50"),
          alu([0.04, sy - 0.008, 0.006], [0, (sy + 0.008) / 2, -0.004]),
        ],
      },
      {
        id: "upper",
        at: S,
        parts: [
          { id: "upper-link", part: "link-120", rot: [0, 0, 90] },
          {
            id: "elbow-servo",
            part: "servo-sg90",
            at: [0, upper, -0.012],
            rot: [90, 0, 0],
            link: { motor: "servo2" },
          },
        ],
      },
      {
        id: "fore",
        at: E,
        parts: [{ id: "fore-link", part: "link-80" }],
        custom: [
          alu([0.03, 0.003, 0.009], [0.085, 0, 0]),
          {
            shape: "sphere" as const,
            radius: 0.005,
            at: [fore, 0, 0] as V,
            color: "#e74c3c",
            mass: 0.001,
          },
        ],
      },
    ],
    joints: [
      {
        id: "shoulder",
        type: "revolute",
        parent: "base",
        child: "upper",
        anchor: S,
        axis: [0, 0, 1],
        limits: [-90, 90],
        drive: { motor: "shoulder-servo", input: "servo1" },
      },
      {
        id: "elbow",
        type: "revolute",
        parent: "upper",
        child: "fore",
        anchor: E,
        axis: [0, 0, 1],
        limits: [-135, 135],
        drive: { motor: "elbow-servo", input: "servo2" },
      },
    ],
  };
}

/** Pan-tilt geometry, m: height of the tilt axis above the floor and of the laser above it. */
export const PAN_TILT = { tiltY: 0.08, laserUp: 0.02 } as const;
/** The laser's height above the floor at rest, m. */
export const PAN_TILT_LASER_Y = PAN_TILT.tiltY + PAN_TILT.laserUp;

/**
 * R1: a pan-tilt with a laser. servo1 pans about +y, servo2 tilts about +z; at rest the laser
 * points along +x, level. The laser marks the first surface its beam hits (a wall).
 */
export function panTilt(): RobotSpecInput {
  const { tiltY, laserUp } = PAN_TILT;
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Pan-tilt laser",
    fixed: true,
    bodies: [
      {
        id: "base",
        parts: [
          { id: "pan-servo", part: "servo-sg90", at: [0, 0.019, 0], link: { motor: "servo1" } },
          { id: "uno", part: "board-uno", at: [-0.09, 0.002, 0] },
        ],
        custom: [alu([0.08, 0.006, 0.08], [0, 0.003, 0], "#2c3e50")],
      },
      {
        id: "pan",
        at: [0, 0.035, 0],
        parts: [
          { id: "plate", part: "plate-pan-tilt", at: [0, 0.001, 0] },
          {
            id: "tilt-servo",
            part: "servo-sg90",
            at: [0, tiltY - 0.035, -0.012],
            rot: [90, 0, 0],
            link: { motor: "servo2" },
          },
        ],
      },
      {
        id: "tilt",
        at: [0, tiltY, 0],
        // The module's lens faces −y; turned +90° about z it faces +x, the pan-tilt's forward.
        parts: [{ id: "laser", part: "head-laser", at: [0, laserUp, 0], rot: [0, 0, 90] }],
      },
    ],
    joints: [
      {
        id: "pan",
        type: "revolute",
        parent: "base",
        child: "pan",
        anchor: [0, 0.035, 0],
        axis: [0, 1, 0],
        limits: [-90, 90],
        drive: { motor: "pan-servo", input: "servo1" },
      },
      {
        id: "tilt",
        type: "revolute",
        parent: "pan",
        child: "tilt",
        anchor: [0, tiltY, 0],
        axis: [0, 0, 1],
        limits: [-60, 60],
        drive: { motor: "tilt-servo", input: "servo2" },
      },
    ],
    tools: [{ part: "laser", range: 5 }],
  };
}

/**
 * SCARA geometry, m: arm height, link lengths, Z travel per stepper turn (T8 screw), and the
 * jaws' height above the floor with Z at 0 steps.
 */
export const SCARA = { armY: 0.18, upper: 0.12, fore: 0.1, lead: 0.008, jawY: 0.08 } as const;

/**
 * R4: a SCARA arm. servo1 shoulder and servo2 elbow turn about +y (MG996R): write(90) points
 * each link along the one before (the arm straight along +x), and a higher angle turns it
 * toward −z (counter-clockwise seen from above). The A4988 "drvZ" steps a NEMA 17 on a T8 lead
 * screw that lowers the gripper (positive steps, 0.04 mm each); servo3 closes the gripper and
 * servo4 turns it about the vertical (write(90): jaws closing across the forearm).
 */
export function scaraArm(): RobotSpecInput {
  const { armY: y, upper, fore, lead } = SCARA;
  const E: V = [upper, y, 0];
  const Z: V = [upper + fore, y, 0];
  const P: V = [upper + fore, y - 0.06, 0];
  const g = gripper(P, "servo3");
  const R: V = [upper + fore, y - 0.06 + 0.012, 0];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "SCARA arm",
    fixed: true,
    bodies: [
      {
        id: "base",
        parts: [
          {
            id: "shoulder-servo",
            part: "servo-mg996r",
            at: [0, y - 0.03, 0],
            link: { motor: "servo1" },
          },
          { id: "uno", part: "board-uno", at: [-0.1, 0.002, 0] },
        ],
        custom: [
          alu([0.1, 0.01, 0.1], [0, 0.005, 0], "#2c3e50"),
          alu([0.03, y - 0.04, 0.03], [0, (y - 0.04) / 2 + 0.01, 0]),
        ],
      },
      {
        id: "upper",
        at: [0, y, 0],
        parts: [
          {
            id: "elbow-servo",
            part: "servo-mg996r",
            at: [upper, -0.03, 0],
            link: { motor: "servo2" },
          },
        ],
        custom: [alu([upper + 0.03, 0.008, 0.03], [upper / 2, 0, 0])],
      },
      {
        id: "fore",
        at: E,
        parts: [
          { id: "z-motor", part: "stepper-nema17", at: [fore, 0.03, 0], link: { driver: "drvZ" } },
          { id: "z-axis", part: "axis-leadscrew-100", at: [fore + 0.02, 0.1, 0], rot: [0, 0, -90] },
        ],
        custom: [alu([fore + 0.03, 0.008, 0.03], [fore / 2, 0, 0])],
      },
      {
        id: "quill",
        at: Z,
        parts: [
          {
            id: "twist-servo",
            part: "servo-sg90",
            at: [0.012, -0.045, 0],
            link: { motor: "servo4" },
          },
        ],
        custom: [alu([0.01, 0.048, 0.01], [0, -0.024, 0])],
      },
      { id: "rotor", at: R, custom: [alu([0.02, 0.006, 0.02], [0, 0, 0])] },
      ...g.bodies,
    ],
    joints: [
      {
        id: "shoulder",
        type: "revolute",
        parent: "base",
        child: "upper",
        anchor: [0, y, 0],
        axis: [0, 1, 0],
        limits: [-120, 120],
        drive: { motor: "shoulder-servo", input: "servo1" },
      },
      {
        id: "elbow",
        type: "revolute",
        parent: "upper",
        child: "fore",
        anchor: E,
        axis: [0, 1, 0],
        limits: [-135, 135],
        drive: { motor: "elbow-servo", input: "servo2" },
      },
      {
        id: "z",
        type: "prismatic",
        parent: "fore",
        child: "quill",
        anchor: Z,
        axis: [0, -1, 0],
        limits: [0, 0.1],
        drive: { motor: "z-motor", input: "drvZ", lead },
      },
      {
        id: "twist",
        type: "revolute",
        parent: "quill",
        child: "rotor",
        anchor: R,
        axis: [0, 1, 0],
        limits: [-90, 90],
        drive: { motor: "twist-servo", input: "servo4" },
      },
      { id: "palm", type: "fixed", parent: "rotor", child: "palm", anchor: P },
      ...g.joints,
    ],
  };
}
