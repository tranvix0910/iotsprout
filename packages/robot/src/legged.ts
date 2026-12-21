import { jansenLeg, type P2 } from "./gait";
import { cross, normalize, type Vec3 } from "./math";
import { ROBOT_SPEC_VERSION, type RobotSpecInput } from "./spec";

/*
 * Legged sample robots (plan 3.3, T15.16), built from catalog parts:
 *
 * - L1 Otto biped: 4 SG90 on board pins (hips about y, ankles about x).
 * - L3 8-servo quadruped and L4 12-servo robot dog on a PCA9685.
 * - L5 12-servo hexapod on a PCA9685.
 * - L6 Theo Jansen walker: one gear motor on an L298N turning a crank, six closed linkages.
 *
 * Servo joints: a pulse of 1472 µs (Servo.h's write(90)) holds the rest pose drawn here, and
 * servo angle a turns the joint by (a − 90)° about its axis (right-hand rule, robot frame).
 * Axes are chosen so that, on every leg, a positive angle moves the foot forward (hips, coxas)
 * or up (hexapod femurs), whatever side the leg is on; see each builder. Joint ids name the
 * leg and the joint ("lf-hip", "rm-coxa"); a PCA9685 leg's drive input is its channel
 * ("pca1:0"), the biped's the servo part on the canvas ("servo1").
 */

type V = Vec3;
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];

/** leg-segment: 60 mm between its hip and knee holes; leg-tip: an 8 mm rubber ball. */
export const LEG_SEGMENT = 0.06;
export const LEG_TIP = 0.008;

/** Hip height below a body plate's origin for the quadruped and hexapod plates, m. */
const HIP_Y = -0.012;

const pca = (channel: number) => `pca1:${channel}`;

interface Part {
  id: string;
  part: string;
  at?: V;
  rot?: V;
  link?: { motor?: string; driver?: string; channel?: string | number };
}

/** Euler angles (XYZ, degrees) turning a part's −y onto horizontal direction `o`. */
function downTo(o: V): V {
  return [0, (Math.atan2(-o[2], o[0]) * 180) / Math.PI, 90];
}

/** Leg order of the quadrupeds: left front, right front, left hind, right hind. */
export const QUAD_LEGS = ["lf", "rf", "lh", "rh"] as const;

/**
 * L3, the 8-servo quadruped: a 160 × 100 mm printed body, four legs of two 60 mm segments on
 * SG90 servos, an Uno and a PCA9685 on top, a 2S LiPo below. Hip servos turn the femur about z
 * (positive swings the foot forward) on PCA9685 channels 0, 2, 4, 6; knee servos turn the tibia
 * about z on channels 1, 3, 5, 7 (QUAD_LEGS order). At rest the legs hang straight down: 128 mm
 * from the hip axis to the bottom of the foot.
 */
export function quadruped8(): RobotSpecInput {
  return quadruped("8-servo quadruped", "servo-sg90", false);
}

/**
 * L4, the 12-servo robot dog: like L3 on MG996R servos, with a third joint per leg, an
 * abduction servo turning the whole leg about x (positive swings the foot outward). Channels
 * per leg i (QUAD_LEGS order): abduction 3i, hip 3i + 1, knee 3i + 2. Carries an MPU6050 at
 * the body's centre, linked to the canvas part "imu1".
 */
export function robotDog(): RobotSpecInput {
  return quadruped("12-servo robot dog", "servo-mg996r", true);
}

function quadruped(name: string, servo: string, abduction: boolean): RobotSpecInput {
  const legs = [
    { id: "lf", x: 0.065, z: -0.065 },
    { id: "rf", x: 0.065, z: 0.065 },
    { id: "lh", x: -0.065, z: -0.065 },
    { id: "rh", x: -0.065, z: 0.065 },
  ];
  const big = servo === "servo-mg996r";
  // Servo cases sit beside each joint, shaft along ±z, case toward the body's centre line.
  const caseOff = big ? 0.022 : 0.014;
  const bodyParts: Part[] = [
    { id: "body", part: "body-quadruped" },
    { id: "uno", part: "board-uno", at: [0.02, 0.002, 0] },
    { id: "pca", part: "driver-pca9685", at: [-0.05, 0.002, 0], rot: [0, 90, 0] },
    { id: "pack", part: "battery-lipo-2s-1000", at: [0, -0.02, 0] },
  ];
  const bodies: { id: string; at: V; parts: Part[] }[] = [];
  const joints: RobotSpecInput["joints"] = [];
  legs.forEach((l, i) => {
    const side = Math.sign(l.z);
    const rot: V = [side > 0 ? 90 : -90, 0, 0];
    const hip: V = [l.x, HIP_Y, l.z];
    const knee: V = [l.x, HIP_Y - LEG_SEGMENT, l.z];
    const ch = abduction ? [3 * i, 3 * i + 1, 3 * i + 2] : [-1, 2 * i, 2 * i + 1];
    let hipParent = "body";
    if (abduction) {
      // The abduction servo sits on the body behind the hip; the shoulder carries the hip servo.
      bodyParts.push({
        id: `${l.id}-abd-servo`,
        part: servo,
        at: [l.x - Math.sign(l.x) * 0.03, HIP_Y + 0.004, l.z - side * caseOff],
        rot: [0, 0, 90],
      });
      bodies.push({
        id: `${l.id}-shoulder`,
        at: hip,
        parts: [{ id: `${l.id}-hip-servo`, part: servo, at: [0, 0, -side * caseOff], rot }],
      });
      joints.push({
        id: `${l.id}-abd`,
        type: "revolute",
        parent: "body",
        child: `${l.id}-shoulder`,
        anchor: hip,
        // Positive turns the foot (below the hip) toward the leg's own side.
        axis: [-side, 0, 0],
        limits: [-45, 45],
        drive: { motor: `${l.id}-abd-servo`, input: pca(ch[0]!) },
      });
      hipParent = `${l.id}-shoulder`;
    } else {
      bodyParts.push({
        id: `${l.id}-hip-servo`,
        part: servo,
        at: [l.x, HIP_Y, l.z - side * caseOff],
        rot,
      });
    }
    bodies.push(
      {
        id: `${l.id}-femur`,
        at: hip,
        parts: [
          { id: `${l.id}-femur`, part: "leg-segment" },
          {
            id: `${l.id}-knee-servo`,
            part: servo,
            at: [0, -LEG_SEGMENT, -side * caseOff],
            rot,
          },
        ],
      },
      {
        id: `${l.id}-tibia`,
        at: knee,
        parts: [
          { id: `${l.id}-tibia`, part: "leg-segment" },
          { id: `${l.id}-tip`, part: "leg-tip", at: [0, -LEG_SEGMENT, 0] },
        ],
      },
    );
    joints.push(
      {
        id: `${l.id}-hip`,
        type: "revolute",
        parent: hipParent,
        child: `${l.id}-femur`,
        anchor: hip,
        axis: [0, 0, 1],
        limits: [-90, 90],
        drive: { motor: `${l.id}-hip-servo`, input: pca(ch[1]!) },
      },
      {
        id: `${l.id}-knee`,
        type: "revolute",
        parent: `${l.id}-femur`,
        child: `${l.id}-tibia`,
        anchor: knee,
        axis: [0, 0, 1],
        limits: [-120, 120],
        drive: { motor: `${l.id}-knee-servo`, input: pca(ch[2]!) },
      },
    );
  });
  return {
    version: ROBOT_SPEC_VERSION,
    name,
    bodies: [{ id: "body", parts: bodyParts }, ...bodies],
    joints,
    sensors: abduction ? [{ part: "imu1", kind: "imu", position: [0, 0.01, 0] }] : [],
    battery: { part: "pack" },
  };
}

/** Leg order of the hexapod: front, middle, hind on the left, then on the right. */
export const HEX_LEGS = ["lf", "lm", "lh", "rf", "rm", "rh"] as const;
/** The hexapod's two tripods (indexes into HEX_LEGS): LF, RM, LH and RF, LM, RH. */
export const HEX_TRIPODS = [
  [0, 4, 2],
  [3, 1, 5],
] as const;

/** Hexapod leg geometry: coxa link 50 mm, femur 60 mm outward, tibia 60 mm down. */
export const HEX_COXA = 0.05;

/**
 * L5, the 12-servo hexapod: a 200 × 140 mm printed body and six legs, each a coxa servo on the
 * body turning the leg about the vertical (positive swings the foot forward) and a femur servo
 * lifting it (positive raises the foot). The femur reaches 60 mm out from the coxa link and the
 * tibia, fixed to it, 60 mm down. Channels per leg i (HEX_LEGS order): coxa 2i, femur 2i + 1.
 */
export function hexapod(): RobotSpecInput {
  const hips: [string, number, number][] = [
    ["lf", 0.09, -0.045],
    ["lm", 0, -0.065],
    ["lh", -0.09, -0.045],
    ["rf", 0.09, 0.045],
    ["rm", 0, 0.065],
    ["rh", -0.09, 0.045],
  ];
  const bodyParts: Part[] = [
    { id: "body", part: "body-hexapod" },
    { id: "uno", part: "board-uno", at: [0.03, 0.002, 0] },
    { id: "pca", part: "driver-pca9685", at: [-0.04, 0.002, 0], rot: [0, 90, 0] },
    { id: "pack", part: "battery-lipo-2s-1000", at: [0, -0.02, 0] },
  ];
  const bodies: { id: string; at: V; parts: Part[] }[] = [];
  const joints: RobotSpecInput["joints"] = [];
  hips.forEach(([id, x, z], i) => {
    // Corner legs point out diagonally, middle legs straight out.
    const o = normalize(x === 0 ? [0, 0, Math.sign(z)] : [Math.sign(x), 0, 2 * Math.sign(z)]);
    const hip: V = [x, HIP_Y, z];
    const femurAt = add(hip, mul(o, HEX_COXA));
    const knee = add(femurAt, mul(o, LEG_SEGMENT));
    bodyParts.push({ id: `${id}-coxa-servo`, part: "servo-sg90", at: [x, HIP_Y + 0.001, z] });
    bodies.push(
      {
        id: `${id}-coxa`,
        at: hip,
        parts: [
          { id: `${id}-coxa-link`, part: "link-50", rot: [0, downTo(o)[1], 0] },
          {
            id: `${id}-femur-servo`,
            part: "servo-sg90",
            at: add(mul(o, HEX_COXA - 0.012), [0, 0.008, 0]),
            rot: [90, 0, 0],
          },
        ],
      },
      {
        id: `${id}-femur`,
        at: femurAt,
        parts: [
          { id: `${id}-femur`, part: "leg-segment", rot: downTo(o) },
          { id: `${id}-tibia`, part: "leg-segment", at: sub(knee, femurAt) },
          { id: `${id}-tip`, part: "leg-tip", at: add(sub(knee, femurAt), [0, -LEG_SEGMENT, 0]) },
        ],
      },
    );
    joints.push(
      {
        id: `${id}-coxa`,
        type: "revolute",
        parent: "body",
        child: `${id}-coxa`,
        anchor: hip,
        axis: [0, Math.sign(z), 0],
        limits: [-60, 60],
        drive: { motor: `${id}-coxa-servo`, input: pca(2 * i) },
      },
      {
        id: `${id}-femur`,
        type: "revolute",
        parent: `${id}-coxa`,
        child: `${id}-femur`,
        anchor: femurAt,
        axis: normalize(cross(o, [0, 1, 0])),
        limits: [-60, 60],
        drive: { motor: `${id}-femur-servo`, input: pca(2 * i + 1) },
      },
    );
  });
  return {
    version: ROBOT_SPEC_VERSION,
    name: "12-servo hexapod",
    bodies: [{ id: "body", parts: bodyParts }, ...bodies],
    joints,
    battery: { part: "pack" },
  };
}

function sub(a: V, b: V): V {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/**
 * L1, the Otto-style biped: a printed head box holding a Nano, two hip SG90s in it turning each
 * leg about the vertical, and an SG90 in each leg rolling its foot about x. Servos are on board pins through Servo.h: hips on
 * "servo1" (left) and "servo2" (right), ankles on "servo3" (left) and "servo4" (right).
 *
 * Signs: hip axis +y on both sides, so a positive angle turns either leg's toe to the left
 * (yaw left); ankle axis +x on both sides, so a positive angle rolls the foot's right edge
 * down (tilting the robot to its left when that foot is on the ground). Gait tables give
 * servo angles; 90 everywhere is standing straight.
 */
export function ottoBiped(): RobotSpecInput {
  const legs: [string, number, string, string][] = [
    ["l", -0.02, "servo1", "servo3"],
    ["r", 0.02, "servo2", "servo4"],
  ];
  // Head box centre at y 0; the hip shafts are 22.5 mm down at its bottom face.
  const hipY = -0.0225;
  const legLen = 0.04;
  const ankleY = hipY - legLen;
  const bodyParts: Part[] = [
    { id: "head", part: "body-biped-otto" },
    { id: "nano", part: "board-nano", at: [0, 0.01, 0] },
    { id: "pack", part: "battery-aa-4", at: [-0.005, -0.004, 0], rot: [0, 90, 0] },
  ];
  const bodies: { id: string; at: V; parts: Part[] }[] = [];
  const joints: RobotSpecInput["joints"] = [];
  for (const [s, z, hipServo, ankleServo] of legs) {
    // Hip servos hang inside the head, shaft down.
    bodyParts.push({
      id: `${s}-hip-servo`,
      part: "servo-sg90",
      at: [0, hipY + 0.014, z],
      rot: [180, 0, 0],
      link: { motor: hipServo },
    });
    bodies.push(
      {
        id: `${s}-leg`,
        at: [0, hipY, z],
        parts: [
          { id: `${s}-leg`, part: "leg-biped-otto" },
          {
            id: `${s}-ankle-servo`,
            part: "servo-sg90",
            at: [0, -legLen + 0.016, 0],
            rot: [0, 0, -90],
            link: { motor: ankleServo },
          },
        ],
      },
      {
        id: `${s}-foot`,
        at: [0, ankleY, z],
        parts: [{ id: `${s}-foot`, part: "foot-biped", at: [0.005, -0.006, Math.sign(z) * 0.006] }],
      },
    );
    joints.push(
      {
        id: `${s}-hip`,
        type: "revolute",
        parent: "head",
        child: `${s}-leg`,
        anchor: [0, hipY, z],
        axis: [0, 1, 0],
        limits: [-60, 60],
        drive: { motor: `${s}-hip-servo`, input: hipServo },
      },
      {
        id: `${s}-ankle`,
        type: "revolute",
        parent: `${s}-leg`,
        child: `${s}-foot`,
        anchor: [0, ankleY, z],
        axis: [1, 0, 0],
        limits: [-60, 60],
        drive: { motor: `${s}-ankle-servo`, input: ankleServo },
      },
    );
  }
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Otto biped",
    bodies: [{ id: "head", parts: bodyParts }, ...bodies],
    joints,
    battery: { part: "pack" },
  };
}

/** Crank phases of the Jansen walker's four crank pins (degrees) and their z planes, m. */
export const JANSEN_CRANKS: [number, number][] = [
  [0, -0.03],
  [180, -0.05],
  [90, 0.03],
  [270, 0.05],
];

/** Crank axle height above the floor at rest: the lowest foot (Jansen's y −91.8) plus its tip. */
const JANSEN_SCALE = 0.001;

/**
 * L6, a Theo Jansen walker with eight legs on one crank: a JGA25 gear motor (on an L298N's
 * channel A, input "l298n1:A") turns a crank with four pins, 0° and 180° on the left, 90° and
 * 270° on the right; each pin drives a leg pair, one facing forward and one mirrored behind.
 * Every leg is Jansen's linkage at 1 unit = 1 mm (crank 15 mm, foot stroke about 37 mm): six
 * laser-cut acrylic links joined by nine pins, three of which close kinematic loops. With
 * those phases the feet on the ground always surround the crank axle (static stability over
 * the whole cycle). Positive motor duty turns the crank so the walker goes forward (+x).
 */
export function jansenWalker(): RobotSpecInput {
  const s = JANSEN_SCALE;
  const at = (p: P2, mirror: boolean, z: number): V => [(mirror ? -p[0] : p[0]) * s, p[1] * s, z];
  /** A 6 × 3 mm acrylic bar from p to q (body frame), as a custom shape. */
  const bar = (p: V, q: V, color = "#f39c12") => {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return {
      shape: "box" as const,
      size: [len + 0.006, 0.006, 0.003] as V,
      at: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2] as V,
      rot: [0, 0, (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI] as V,
      color,
      // Acrylic 1190 kg/m³.
      mass: 1190 * (len + 0.006) * 0.006 * 0.003,
    };
  };
  const rel = (p: V, o: V): V => [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
  const bodies: { id: string; at: V; parts?: Part[]; custom?: ReturnType<typeof bar>[] }[] = [];
  const joints: RobotSpecInput["joints"] = [];
  const crankArms: ReturnType<typeof bar>[] = [];
  const zAxis: V = [0, 0, 1];
  for (const [phase, z] of JANSEN_CRANKS) {
    const pin = jansenLeg(phase).A;
    crankArms.push(bar([0, 0, z], at(pin, false, z), "#7f8c8d"));
    for (const mirror of [false, true]) {
      const id = `${phase}${mirror ? "b" : "f"}`;
      // A mirrored leg at crank angle φ is the forward linkage at 180° − φ, flipped in x.
      const P = jansenLeg(mirror ? 180 - phase : phase);
      const pt = (k: keyof typeof P) => at(P[k], mirror, z);
      const [A, B, C, D, E, F, G] = (["A", "B", "C", "D", "E", "F", "G"] as const).map(pt) as V[];
      const link = (name: string, origin: V, edges: [V, V][], parts: Part[] = []) =>
        bodies.push({
          id: `${id}-${name}`,
          at: origin,
          custom: edges.map(([p, q]) => bar(rel(p, origin), rel(q, origin))),
          parts,
        });
      link("j", A!, [[A!, C!]]);
      link("bce", B!, [
        [B!, C!],
        [C!, E!],
        [E!, B!],
      ]);
      link("k", A!, [[A!, D!]]);
      link("c", B!, [[B!, D!]]);
      link("f", E!, [[E!, F!]]);
      link(
        "dfg",
        D!,
        [
          [D!, F!],
          [F!, G!],
          [G!, D!],
        ],
        [{ id: `${id}-tip`, part: "leg-tip", at: rel(G!, D!) }],
      );
      const pinJoint = (name: string, parent: string, child: string, anchor: V, loop = false) =>
        joints.push({
          id: `${id}-${name}`,
          type: "revolute",
          parent,
          child: `${id}-${child}`,
          anchor,
          axis: zAxis,
          loop,
        });
      pinJoint("a1", "crank", "j", A!);
      pinJoint("a2", "crank", "k", A!);
      pinJoint("b1", "frame", "bce", B!);
      pinJoint("b2", "frame", "c", B!);
      pinJoint("e", `${id}-bce`, "f", E!);
      pinJoint("d1", `${id}-c`, "dfg", D!);
      pinJoint("c", `${id}-j`, "bce", C!, true);
      pinJoint("d2", `${id}-k`, "c", D!, true);
      pinJoint("ff", `${id}-f`, "dfg", F!, true);
    }
  }
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Jansen walker",
    bodies: [
      {
        id: "frame",
        parts: [
          { id: "motor", part: "motor-jga25", at: [0, 0.03, 0], rot: [0, 90, 0] },
          { id: "uno", part: "board-uno", at: [0, 0.05, 0] },
          { id: "driver", part: "driver-l298n", at: [-0.06, 0.045, 0] },
          { id: "pack", part: "battery-18650-2s", at: [0.06, 0.045, 0] },
        ],
        custom: [
          // The deck and the two side plates that hold the crank axle and the fixed pivots.
          {
            shape: "box",
            size: [0.16, 0.004, 0.12],
            at: [0, 0.035, 0],
            color: "#d35400",
            mass: 0.06,
          },
          {
            shape: "box",
            size: [0.1, 0.05, 0.003],
            at: [0, 0.01, -0.065],
            color: "#d35400",
            mass: 0.015,
          },
          {
            shape: "box",
            size: [0.1, 0.05, 0.003],
            at: [0, 0.01, 0.065],
            color: "#d35400",
            mass: 0.015,
          },
        ],
      },
      {
        id: "crank",
        custom: [
          {
            shape: "cylinder",
            radius: 0.003,
            height: 0.13,
            rot: [90, 0, 0],
            color: "#7f8c8d",
            mass: 0.007,
          },
          ...crankArms,
        ],
      },
      ...bodies,
    ],
    joints: [
      {
        id: "crank",
        type: "revolute",
        parent: "frame",
        child: "crank",
        anchor: [0, 0, 0],
        // Positive duty turns the crank clockwise seen from +z: the feet push back.
        axis: [0, 0, -1],
        drive: { motor: "motor", input: "l298n1:A" },
      },
      ...joints,
    ],
    battery: { part: "pack" },
  };
}

/** Humanoid geometry, m: hip half-width, thigh and shin (axis to axis), hip and ankle links. */
export const HUMANOID = {
  hipZ: 0.025,
  thigh: 0.06,
  shin: 0.06,
  /** Hip roll axis to hip pitch axis, and ankle pitch axis to ankle roll axis. */
  hipLink: 0.02,
  ankleLink: 0.015,
} as const;

/** Leg order and channel base of the humanoid: left leg on channels 0–4, right on 5–9. */
export const HUMANOID_LEGS = ["l", "r"] as const;
/** Joints of one humanoid leg, in PCA9685 channel order. */
export const HUMANOID_JOINTS = [
  "hip-roll",
  "hip-pitch",
  "knee",
  "ankle-pitch",
  "ankle-roll",
] as const;

/**
 * L2, a 10-servo humanoid biped: a printed torso (the Otto head box) holding an Uno, a PCA9685
 * and a 2S LiPo, and two legs of five MG90S servos each on U brackets: hip roll, hip pitch,
 * knee, ankle pitch, ankle roll. Left leg on channels 0–4, right leg on 5–9, in
 * HUMANOID_JOINTS order.
 *
 * Signs (servo angle a turns the joint by a − 90°): pitch joints turn about +z, so a positive
 * hip pitch swings the foot forward, a knee bends with a negative angle, and a positive ankle
 * pitch lifts the toe. Roll joints turn about +x, so a positive hip roll swings the foot to the
 * left (−z); with both feet on the floor, both hips at +θ and both ankles at −θ slide the
 * torso to the right, over the right foot, and keep it level. The foot stays flat when
 * ankle pitch = −(hip pitch + knee) and ankle roll = −hip roll.
 */
export function humanoidBiped(): RobotSpecInput {
  const { hipZ, thigh, shin, hipLink, ankleLink } = HUMANOID;
  const hipY = -0.0225;
  const bodyParts: Part[] = [
    { id: "torso", part: "body-biped-otto" },
    { id: "uno", part: "board-uno", at: [0, 0.0225, 0], rot: [0, 90, 0] },
    { id: "pca", part: "driver-pca9685", at: [-0.03, 0.005, 0], rot: [0, 0, 90] },
    { id: "pack", part: "battery-lipo-2s-1000", at: [0, 0.0345, 0], rot: [0, 90, 0] },
  ];
  const bodies: RobotSpecInput["bodies"] = [];
  const joints: RobotSpecInput["joints"] = [];
  HUMANOID_LEGS.forEach((s, leg) => {
    const z = leg === 0 ? -hipZ : hipZ;
    const yRoll = hipY - 0.004;
    const yPitch = yRoll - hipLink;
    const yKnee = yPitch - thigh;
    const yAnkle = yKnee - shin;
    const yFoot = yAnkle - ankleLink;
    const servo = (id: string, at: V, rot: V = [0, 0, 0]): Part => ({
      id: `${s}-${id}-servo`,
      part: "servo-mg90s",
      at,
      rot,
    });
    bodyParts.push(servo("hip-roll", [0, hipY + 0.012, z], [0, 0, 90]));
    bodies.push(
      {
        id: `${s}-hip`,
        at: [0, yRoll, z],
        parts: [
          {
            id: `${s}-hip-bracket`,
            part: "bracket-servo-u",
            at: [0, -hipLink - 0.002, 0],
            rot: [180, 0, 0],
          },
          servo("hip-pitch", [0, -hipLink, 0], [90, 0, 0]),
        ],
      },
      {
        id: `${s}-thigh`,
        at: [0, yPitch, z],
        parts: [
          { id: `${s}-thigh`, part: "leg-segment" },
          servo("knee", [0, -thigh, 0], [90, 0, 0]),
        ],
      },
      {
        id: `${s}-shin`,
        at: [0, yKnee, z],
        parts: [
          { id: `${s}-shin`, part: "leg-segment" },
          servo("ankle-pitch", [0, -shin, 0], [90, 0, 0]),
        ],
      },
      {
        id: `${s}-ankle`,
        at: [0, yAnkle, z],
        parts: [servo("ankle-roll", [0, -ankleLink / 2, 0], [0, 0, 90])],
      },
      {
        id: `${s}-foot`,
        at: [0, yFoot, z],
        parts: [{ id: `${s}-foot`, part: "foot-biped", at: [0.005, -0.008, 0] }],
        // A 90 × 55 mm aluminium sole, 10 mm toward the outside: one foot must hold the whole
        // robot's centre of mass, so it needs a wider support area than the 35 mm Otto foot.
        custom: [
          {
            shape: "box",
            size: [0.09, 0.003, 0.055],
            at: [0.01, -0.011, Math.sign(z) * 0.01],
            color: "#b8bec6",
            mass: 2700 * 0.09 * 0.003 * 0.055,
            friction: 0.9,
          },
        ],
      },
    );
    const ch = 5 * leg;
    const j = (
      name: (typeof HUMANOID_JOINTS)[number],
      parent: string,
      child: string,
      y: number,
      axis: V,
      k: number,
    ) =>
      joints.push({
        id: `${s}-${name}`,
        type: "revolute",
        parent,
        child,
        anchor: [0, y, z],
        axis,
        limits: [-90, 90],
        drive: { motor: `${s}-${name}-servo`, input: pca(ch + k) },
      });
    j("hip-roll", "torso", `${s}-hip`, yRoll, [1, 0, 0], 0);
    j("hip-pitch", `${s}-hip`, `${s}-thigh`, yPitch, [0, 0, 1], 1);
    j("knee", `${s}-thigh`, `${s}-shin`, yKnee, [0, 0, 1], 2);
    j("ankle-pitch", `${s}-shin`, `${s}-ankle`, yAnkle, [0, 0, 1], 3);
    j("ankle-roll", `${s}-ankle`, `${s}-foot`, yFoot, [1, 0, 0], 4);
  });
  return {
    version: ROBOT_SPEC_VERSION,
    name: "10-servo humanoid",
    bodies: [{ id: "torso", parts: bodyParts }, ...bodies],
    joints,
    battery: { part: "pack" },
  };
}
