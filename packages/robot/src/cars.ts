import { ROBOT_SPEC_VERSION, type RobotSpecInput } from "./spec";

/*
 * Car-like robots (plan W3, W4, W11): front wheels steered by one servo through Ackermann
 * geometry, rear wheels driven by one motor through a differential, and a coil-over strut at
 * each corner. Frames as everywhere: +x forward, +y up, +z to the right.
 *
 * Body tree per corner: for a front corner, chassis → knuckle (revolute about y, the steering
 * servo) → strut (prismatic along y, spring and damper) → wheel (revolute about z); a rear
 * corner has no knuckle. The kingpin runs through the wheel centre (no scrub radius), so the
 * Ackermann offset of each knuckle is its wheel's lateral position.
 */

type V3 = [number, number, number];

export interface CarOptions {
  /** Spring rate per corner, N/m, and damping, N·s/m (0 stiffness: no suspension, rigid). */
  stiffness?: number;
  damping?: number;
  /** Extra parts on the chassis (sensors, their mounts). */
  extraParts?: NonNullable<RobotSpecInput["bodies"][number]["parts"]>;
  sensors?: RobotSpecInput["sensors"];
  /** The world input the steering servo reads (the circuit's servo part id). */
  steerInput?: string;
  /** The world input the drive motor reads (an L298N channel or an ESC). */
  driveInput?: string;
}

interface Layout {
  name: string;
  chassis: string;
  wheel: string;
  /** Wheel radius, m. */
  radius: number;
  /** Front and rear axle x, m (wheelbase = front − rear). */
  front: number;
  rear: number;
  /** Wheel centre z (half the track), m. */
  half: number;
  /** Axle height in the chassis frame, m. */
  axleY: number;
  servo: string;
  servoAt: V3;
  motor: string;
  motorAt: V3;
  motorRot?: V3;
  pack: string;
  packAt: V3;
  board: string;
  boardAt: V3;
  driver?: string;
  driverAt?: V3;
  strut: string;
  knuckle: string;
  /**
   * How far inboard of the wheel centre the shock and the knuckle part are drawn, m. Their
   * colliders then touch only bodies they are jointed to (whose contacts are off): the shock
   * overlaps its own tyre, the kingpin clears the tyre and lies inside the chassis' axle box.
   */
  shockIn: number;
  knuckleIn: number;
  maxSteer: number;
  stiffness: number;
  damping: number;
  /** Suspension travel each way, m. */
  travel: number;
}

function car(l: Layout, o: CarOptions): RobotSpecInput {
  const wheelbase = Math.round((l.front - l.rear) * 1e6) / 1e6;
  const k = o.stiffness ?? l.stiffness;
  const c = o.damping ?? l.damping;
  const steer = o.steerInput ?? "servo1";
  const drive = o.driveInput ?? "l298n1:A";
  const corners = [
    ["fl", l.front, -l.half],
    ["fr", l.front, l.half],
    ["rl", l.rear, -l.half],
    ["rr", l.rear, l.half],
  ] as const;
  const bodies: RobotSpecInput["bodies"] = [
    {
      id: "chassis",
      parts: [
        { id: "frame", part: l.chassis },
        { id: "steer", part: l.servo, at: l.servoAt, link: { motor: steer } },
        {
          id: "motor",
          part: l.motor,
          at: l.motorAt,
          rot: l.motorRot ?? [0, 0, 0],
          ...(l.driver ? { link: { motor: "m1", driver: "l298n1", channel: "A" } } : {}),
        },
        { id: "pack", part: l.pack, at: l.packAt },
        { id: "board", part: l.board, at: l.boardAt },
        ...(l.driver ? [{ id: "driver", part: l.driver, at: l.driverAt! }] : []),
        ...(o.extraParts ?? []),
      ],
    },
  ];
  const joints: NonNullable<RobotSpecInput["joints"]> = [];
  for (const [id, x, z] of corners) {
    const at: V3 = [x, l.axleY, z];
    const front = id[0] === "f";
    const inward = z < 0 ? 1 : -1;
    let hub = "chassis";
    if (front) {
      // The knuckle hangs on the chassis and the strut on the knuckle, so the strut turns with
      // the steering as a MacPherson strut does. (With the strut first, the solver let the light
      // knuckle lag the servo by several degrees under load.)
      bodies.push({
        id: `${id}-knuckle`,
        at,
        parts: [{ id: `${id}-hub`, part: l.knuckle, at: [0, 0, inward * l.knuckleIn] }],
      });
      joints.push({
        id: `${id}-steer`,
        type: "revolute",
        parent: hub,
        child: `${id}-knuckle`,
        anchor: at,
        axis: [0, 1, 0],
        drive: { motor: "steer", input: steer },
        ackermann: { wheelbase, maxSteer: l.maxSteer },
      });
      hub = `${id}-knuckle`;
    }
    bodies.push({
      id: `${id}-strut`,
      at,
      parts: [{ id: `${id}-shock`, part: l.strut, at: [0, 0.02, inward * l.shockIn] }],
    });
    joints.push({
      id: `${id}-susp`,
      type: "prismatic",
      parent: hub,
      child: `${id}-strut`,
      anchor: at,
      axis: [0, 1, 0],
      ...(k > 0
        ? {
            limits: [-l.travel, l.travel] as [number, number],
            spring: { stiffness: k, damping: c },
          }
        : { limits: [0, 0] as [number, number] }),
    });
    bodies.push({ id, at, parts: [{ id: `${id}-tyre`, part: l.wheel }] });
    joints.push({
      id,
      type: "revolute",
      parent: `${id}-strut`,
      child: id,
      anchor: at,
      // Positive speed about −z rolls the car forward (as on the 2WD car).
      axis: [0, 0, -1],
      ...(front ? {} : { drive: { motor: "motor", input: drive } }),
    });
  }
  return {
    version: ROBOT_SPEC_VERSION,
    name: l.name,
    bodies,
    joints,
    sensors: o.sensors ?? [],
    battery: { part: "pack" },
  };
}

/** Where the W3 car's parts sit; exported for samples that add sensors around them. */
export const ACKERMANN_CAR = {
  wheelbase: 0.18,
  track: 0.18,
  wheelRadius: 0.0325,
  /** Height of the chassis plate above the floor at rest (springs settled), about. */
  plateHeight: 0.04,
  maxSteer: 30,
} as const;

/**
 * W3, the 1/16 Ackermann car: the `chassis-ackermann` rolling chassis (180 mm wheelbase,
 * 180 mm track), an SG90 steering both front knuckles, a JGA25-370 on an L298N (channel A)
 * driving the rear axle through the differential, 65 mm RC tyres, a 2S 18650 pack and an Uno.
 * Coil-overs: 400 N/m and 6 N·s/m per corner (about 4 mm of sag under its 0.7 kg).
 */
export function ackermannCar(o: CarOptions = {}): RobotSpecInput {
  return car(
    {
      name: "Ackermann car",
      chassis: "chassis-ackermann",
      wheel: "wheel-rc-65",
      radius: 0.0325,
      front: 0.09,
      rear: -0.09,
      half: 0.09,
      axleY: -0.008,
      servo: "servo-sg90",
      servoAt: [0.06, 0.0133, 0],
      motor: "motor-jga25",
      // Across the car above the differential, its shaft along z.
      motorAt: [-0.07, 0.0145, 0],
      motorRot: [0, 90, 0],
      pack: "battery-18650-2s",
      packAt: [-0.01, 0.012, 0],
      board: "board-uno",
      boardAt: [0.05, 0.026, 0],
      driver: "driver-l298n",
      // On top of the pack.
      driverAt: [-0.01, 0.022, 0],
      strut: "strut-coilover",
      knuckle: "knuckle-steering",
      shockIn: 0.012,
      knuckleIn: 0.02,
      maxSteer: ACKERMANN_CAR.maxSteer,
      stiffness: 400,
      damping: 6,
      travel: 0.012,
    },
    o,
  );
}

/**
 * W4, the 1/10 race car (F1TENTH style): `chassis-race` (320 mm wheelbase, 250 mm track),
 * an MG996R steering, a 540 brushed motor with its gearbox driving the rear axle, 110 mm RC
 * tyres with the slip model, a 2S LiPo. The motor reads an ESC-style input (`esc1`, a duty
 * 0–1 from the actuator bridge) unless `driveInput` names another.
 */
export function raceCar(o: CarOptions = {}): RobotSpecInput {
  return car(
    {
      name: "1/10 race car",
      chassis: "chassis-race",
      wheel: "wheel-rc-110",
      radius: 0.055,
      front: 0.16,
      rear: -0.16,
      // Wide enough that the steered 110 mm tyres clear the 160 mm plate.
      half: 0.125,
      axleY: 0,
      servo: "servo-mg996r",
      servoAt: [0.1, 0.0214, 0],
      motor: "motor-hub-rc540",
      motorAt: [-0.08, 0.0225, 0],
      pack: "battery-lipo-2s-1000",
      packAt: [0, 0.0095, 0],
      board: "board-uno",
      boardAt: [0.02, 0.052, 0],
      strut: "strut-coilover-10",
      knuckle: "knuckle-steering-10",
      shockIn: 0.03,
      knuckleIn: 0.03,
      maxSteer: 25,
      stiffness: 1500,
      damping: 25,
      travel: 0.015,
    },
    { driveInput: "esc1", ...o },
  );
}

/**
 * W11, the W3 car towing the `chassis-trailer` on a hitch ball: a ball joint 12 cm behind the
 * rear axle and a free-rolling trailer axle 30 cm behind the hitch.
 */
export function carWithTrailer(o: CarOptions = {}): RobotSpecInput {
  const base = ackermannCar(o);
  const hitch: V3 = [-0.145, 0.004, 0];
  // The trailer's tow bar ends at its "hitch" snap (x +0.16 in its frame).
  const trailerAt: V3 = [hitch[0] - 0.16, 0.004, 0];
  const axle: V3 = [trailerAt[0] - 0.02, -0.008, 0];
  const chassis = base.bodies[0]!;
  return {
    ...base,
    name: "Car with trailer",
    bodies: [
      {
        ...chassis,
        parts: [
          ...(chassis.parts ?? []),
          { id: "ball", part: "hitch-ball", at: [-0.139, 0.004, 0], rot: [0, 180, 0] },
        ],
      },
      ...base.bodies.slice(1),
      { id: "trailer", at: trailerAt, parts: [{ id: "bed", part: "chassis-trailer" }] },
      ...(["tl", "tr"] as const).map((id) => ({
        id,
        at: [axle[0], axle[1], id === "tl" ? -0.08 : 0.08] as V3,
        parts: [{ id: `${id}-tyre`, part: "wheel-rc-65" }],
      })),
    ],
    joints: [
      ...(base.joints ?? []),
      { id: "hitch", type: "ball", parent: "chassis", child: "trailer", anchor: hitch },
      ...(["tl", "tr"] as const).map((id) => ({
        id,
        type: "revolute" as const,
        parent: "trailer",
        child: id,
        anchor: [axle[0], axle[1], id === "tl" ? -0.08 : 0.08] as V3,
        axis: [0, 0, -1] as V3,
      })),
    ],
  };
}

export const CAR_SAMPLES = { ackermannCar, raceCar, carWithTrailer } as const;
