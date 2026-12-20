import { ROBOT_SPEC_VERSION, type RobotSpecInput } from "./spec";

/*
 * Aircraft sample robots (plan 3.5, T15.22): a 1 m trainer plane (D9), a flying wing (D10), a
 * 450 helicopter (D8) and a quad-plane VTOL (D11), built from catalog parts. Frames as every
 * robot: +x is the nose, +y up, +z the right wing. Roll is positive right wing down, pitch
 * positive nose up.
 *
 * Servos link to the canvas servos by id (servo1…), ESCs to the canvas ESCs (esc1…). A servo
 * at 90° holds its surface neutral; more than 90° moves the surface as each builder says. The
 * world's aero model (packages/world aero.ts) reads those servos and the wings' strips.
 */

type V = [number, number, number];
interface Part {
  id: string;
  part: string;
  at?: V;
  rot?: V;
  mount?: { to: string; onto: string; snap: string };
  link?: { motor?: string; driver?: string; channel?: string | number; sensor?: string };
}

const sensors = (gps: boolean, baro: boolean, at: V): RobotSpecInput["sensors"] => [
  { part: "imu1", kind: "imu", position: at },
  ...(gps
    ? [
        {
          part: "gps1",
          kind: "gps" as const,
          position: [at[0] - 0.05, at[1] + 0.01, 0] as V,
          noise: 0.2,
        },
        {
          part: "compass1",
          kind: "compass" as const,
          position: [at[0] - 0.05, at[1] + 0.02, 0.03] as V,
        },
      ]
    : []),
  ...(baro
    ? [{ part: "baro1", kind: "barometer" as const, position: [at[0] + 0.03, at[1], 0.02] as V }]
    : []),
];

/** The avionics every plane carries: Nano, MPU6050, GPS + compass (optional) and BMP280. */
function avionics(at: V, gps: boolean, baro = true): Part[] {
  return [
    { id: "nano", part: "board-nano", at: [at[0] + 0.06, at[1] - 0.006, 0] },
    { id: "imu", part: "module-mpu6050", at, link: { sensor: "imu1" } },
    ...(gps
      ? [
          {
            id: "gps",
            part: "sensor-gps",
            at: [at[0] - 0.05, at[1] + 0.004, 0] as V,
            link: { sensor: "gps1" },
          },
          {
            id: "compass",
            part: "sensor-compass",
            at: [at[0] - 0.05, at[1] + 0.012, 0.03] as V,
            link: { sensor: "compass1" },
          },
        ]
      : []),
    ...(baro
      ? [
          {
            id: "baro",
            part: "module-bmp280",
            at: [at[0] + 0.03, at[1], 0.02] as V,
            link: { sensor: "baro1" },
          },
        ]
      : []),
  ];
}

export interface PlaneOptions {
  /** Add a NEO-6M GPS ("gps1") and a QMC5883L compass ("compass1"). Default true. */
  gps?: boolean;
  name?: string;
}

/**
 * D9, a 1 m high-wing trainer: EPO fuselage, Clark-Y wing at +2° incidence, tailplane at −1°,
 * fin, tricycle gear on foam wheels, a 2212 920 KV motor with a 9×6 prop on ESC "esc1" and a
 * 3S 2200 mAh pack, about 0.95 kg. Servos: "servo1" ailerons (one servo, both surfaces; more
 * than 90° rolls right), "servo2" elevator (more than 90° pitches the nose up), "servo3"
 * rudder (more than 90° yaws the nose right) — the sketch writes 90 ± the command.
 *
 * The centre of mass sits at 25–30% of the wing chord, ahead of the neutral point, so the
 * plane is stable in pitch: the tail pushes it back to the trimmed angle of attack.
 */
export function trainerPlane(o: PlaneOptions = {}): RobotSpecInput {
  const gps = o.gps ?? true;
  // The wing's leading edge at x = 0.14 (chord 0.18): quarter chord at 0.095.
  const wingAt: V = [0.05, 0.055, 0];
  const parts: Part[] = [
    { id: "fuselage", part: "fuselage-plane" },
    // +2° incidence: the wing meets the air 2° more than the fuselage does.
    { id: "wing", part: "wing-1000", at: wingAt, rot: [0, 0, 2] },
    { id: "aileron-left", part: "surface-aileron", at: [-0.04, 0.055, -0.33] },
    { id: "aileron-right", part: "surface-aileron", at: [-0.04, 0.055, 0.33] },
    { id: "hstab", part: "tail-h-stab", at: [-0.66, 0.012, 0], rot: [0, 0, -1] },
    { id: "elevator", part: "surface-elevator", at: [-0.71, 0.012, 0] },
    { id: "fin", part: "tail-v-fin", at: [-0.66, 0.015, 0] },
    { id: "rudder", part: "surface-rudder", at: [-0.71, 0.085, 0], rot: [90, 0, 0] },
    { id: "gear", part: "gear-plane-main", at: [0.02, -0.035, 0] },
    { id: "nose-gear", part: "gear-plane-nose", at: [0.28, -0.035, 0] },
    {
      id: "motor1",
      part: "motor-2212",
      at: [0.36, 0, 0],
      rot: [0, 0, -90],
      link: { motor: "esc1", driver: "esc1" },
    },
    { id: "prop1", part: "prop-9060", mount: { to: "motor1", onto: "prop", snap: "hub" } },
    { id: "pack", part: "battery-lipo-3s-2200", at: [0.17, -0.012, 0] },
    { id: "servo-ail", part: "servo-sg90", at: [0.06, 0.03, 0.03], link: { motor: "servo1" } },
    { id: "servo-ele", part: "servo-sg90", at: [-0.05, -0.005, -0.02], link: { motor: "servo2" } },
    { id: "servo-rud", part: "servo-sg90", at: [-0.05, -0.005, 0.02], link: { motor: "servo3" } },
    ...avionics([0.0, -0.005, 0], gps),
  ];
  // Wheels on free axles: main wheels 320 mm apart under the wing, the nose wheel ahead.
  const wheel = (id: string, at: V): RobotSpecInput["bodies"][number] => ({
    id,
    at,
    parts: [{ id: `${id}-tyre`, part: "wheel-plane-55" }],
  });
  const axle = (id: string, at: V) => ({
    id: `${id}-axle`,
    type: "revolute" as const,
    parent: "fuselage",
    child: id,
    anchor: at,
    axis: [0, 0, 1] as V,
  });
  const wl: V = [0.02, -0.13, -0.16],
    wr: V = [0.02, -0.13, 0.16],
    wn: V = [0.28, -0.135, 0];
  return {
    version: ROBOT_SPEC_VERSION,
    name: o.name ?? "1 m trainer plane",
    bodies: [
      { id: "fuselage", parts },
      wheel("wheel-left", wl),
      wheel("wheel-right", wr),
      wheel("wheel-nose", wn),
    ],
    joints: [axle("wheel-left", wl), axle("wheel-right", wr), axle("wheel-nose", wn)],
    sensors: sensors(gps, true, [0, -0.005, 0]),
    battery: { part: "pack" },
    aero: {
      surfaces: [
        // One servo: past 90° the left aileron goes down and the right one up, a roll to the right.
        { part: "aileron-left", wing: "wing", servo: "servo-ail", sign: 1 },
        { part: "aileron-right", wing: "wing", servo: "servo-ail", sign: -1 },
        // Elevator trailing edge up (negative δ on the tail) pitches the nose up.
        { part: "elevator", wing: "hstab", servo: "servo-ele", sign: -1 },
        // Fin lift toward +z (right) pushes the tail right, so the nose yaws left: invert.
        { part: "rudder", wing: "fin", servo: "servo-rud", sign: -1 },
      ],
      rotorHeads: [],
    },
  };
}

/**
 * D10, a 1 m swept EPP flying wing: a 2212 motor with a 9×6 pusher prop at the back
 * ("esc1"), two elevons on "servo1" (left) and "servo2" (right), a 3S 1300 pack in the nose,
 * a belly skid, about 0.5 kg. It is hand-launched (the sandbox starts it at 10 m/s). More than 90° on an elevon servo moves its trailing edge up.
 * Elevon mixing is the sketch's job: pitch moves both the same way, roll opposite.
 */
export function flyingWing(o: PlaneOptions = {}): RobotSpecInput {
  const gps = o.gps ?? true;
  const parts: Part[] = [
    { id: "wing", part: "wing-flying-800", rot: [0, 0, 1] },
    { id: "elevon-left", part: "surface-elevon", at: [-0.13, 0, -0.32] },
    { id: "elevon-right", part: "surface-elevon", at: [-0.13, 0, 0.32] },
    { id: "skid", part: "skid-flying-wing", at: [0.0, -0.015, 0] },
    // Pusher: the motor at the trailing edge, its thrust (+y of the prop) pointing forward.
    {
      id: "motor1",
      part: "motor-2212",
      at: [-0.13, 0.0, 0],
      rot: [0, 0, -90],
      link: { motor: "esc1", driver: "esc1" },
    },
    { id: "prop1", part: "prop-9060", mount: { to: "motor1", onto: "prop", snap: "hub" } },
    // The pack forward puts the centre of mass about 15 mm ahead of the neutral point.
    { id: "pack", part: "battery-lipo-3s-1300", at: [0.11, 0.002, 0] },
    { id: "servo-left", part: "servo-sg90", at: [-0.03, 0.0, -0.1], link: { motor: "servo1" } },
    { id: "servo-right", part: "servo-sg90", at: [-0.03, 0.0, 0.1], link: { motor: "servo2" } },
    ...avionics([0.0, 0.004, 0], gps),
  ];
  return {
    version: ROBOT_SPEC_VERSION,
    name: o.name ?? "1 m flying wing",
    bodies: [{ id: "wing", parts }],
    joints: [],
    sensors: sensors(gps, true, [0.0, 0.004, 0]),
    battery: { part: "pack" },
    aero: {
      surfaces: [
        // Servo past 90° lifts the trailing edge: negative δ.
        { part: "elevon-left", wing: "wing", servo: "servo-left", sign: -1 },
        { part: "elevon-right", wing: "wing", servo: "servo-right", sign: -1 },
      ],
      rotorHeads: [],
    },
  };
}

/**
 * D8, a 450 collective-pitch helicopter: a 3500 KV motor on ESC "esc1" turns the main rotor
 * through 150:13 gears, and a torque tube turns the tail rotor 4.5 times faster. Three swashplate
 * servos in 120° CCPM, written out as mixing in the sketch: "servo1" front-left, "servo2"
 * front-right, "servo3" back (each more than 90° raises its corner and adds pitch on that side),
 * and "servo4" the tail pitch (more than 90° pushes the tail left, yawing the nose right; the
 * tail needs some pitch at hover to cancel the main rotor's twist).
 * MPU6050 on the frame, a downward VL53L0X for height. About 0.85 kg.
 *
 * The main rotor turns clockwise seen from above, so its drag twists the body counter-clockwise
 * (nose left); the tail rotor pushes the tail right to cancel it.
 */
export function helicopter450(): RobotSpecInput {
  const parts: Part[] = [
    { id: "frame", part: "fuselage-heli-450" },
    { id: "skids", part: "landing-skids-450", at: [0, 0.02, 0] },
    {
      id: "motor1",
      part: "motor-heli-450",
      at: [0.04, 0.03, 0],
      link: { motor: "esc1", driver: "esc1" },
    },
    { id: "head", part: "rotor-head-450", at: [0, 0.2, 0] },
    { id: "tail-rotor", part: "rotor-tail-450", at: [-0.5, 0.02, 0.02] },
    { id: "pack", part: "battery-lipo-3s-2200", at: [0.07, -0.025, 0] },
    { id: "nano", part: "board-nano", at: [-0.04, 0.056, 0] },
    { id: "servo-fl", part: "servo-sg90", at: [0.04, 0.06, -0.035], link: { motor: "servo1" } },
    { id: "servo-fr", part: "servo-sg90", at: [0.04, 0.06, 0.035], link: { motor: "servo2" } },
    { id: "servo-back", part: "servo-sg90", at: [-0.06, 0.06, 0], link: { motor: "servo3" } },
    { id: "servo-tail", part: "servo-sg90", at: [-0.12, 0.03, 0.02], link: { motor: "servo4" } },
    { id: "imu", part: "module-mpu6050", at: [0, -0.05, 0], link: { sensor: "imu1" } },
    {
      id: "tof",
      part: "sensor-tof",
      at: [0.03, -0.06, 0],
      rot: [0, 0, -90],
      link: { sensor: "tof1" },
    },
  ];
  // 120° CCPM: blade pitch per degree of servo travel (a 1:2 linkage on each ball link).
  // Collective: all three the same way. Roll: the two front servos opposite (the back one
  // still). Pitch: back servo against the two front ones, half each.
  const k = 0.5;
  return {
    version: ROBOT_SPEC_VERSION,
    name: "450 helicopter",
    bodies: [{ id: "frame", parts }],
    joints: [],
    sensors: [
      { part: "imu1", kind: "imu", position: [0, -0.05, 0] },
      { part: "tof1", kind: "tof", position: [0.03, -0.067, 0], pitch: -90 },
    ],
    battery: { part: "pack" },
    aero: {
      surfaces: [],
      rotorHeads: [
        {
          part: "head",
          motor: "motor1",
          gear: 13 / 150,
          servos: [
            { servo: "servo-fl", collective: k / 3, roll: k / 2, pitch: k / 3 },
            { servo: "servo-fr", collective: k / 3, roll: -k / 2, pitch: k / 3 },
            { servo: "servo-back", collective: k / 3, roll: 0, pitch: (-2 * k) / 3 },
          ],
        },
        {
          // Tail rotor: positive pitch pushes the tail left (−z), turning the nose right.
          part: "tail-rotor",
          from: "head",
          gear: 4.5,
          servos: [{ servo: "servo-tail", collective: 0.5 }],
        },
      ],
    },
  };
}

/**
 * D11, a 1.2 m quad-plane VTOL: four 2212 lift motors with 10" props on the wing's booms (ESCs
 * esc1–esc4, numbered as the quad's: 1 front right CCW, 2 rear right CW, 3 rear left CCW,
 * 4 front left CW), a fifth 2212 pusher at the back of the pod (esc5), ailerons on "servo1"
 * and an elevator on "servo2" (as the trainer's), a 4S 1500 pack, MPU6050, BMP280, GPS and
 * compass. About 1.6 kg. It takes off as a quad, accelerates on the pusher, and once the wing
 * carries it the lift motors stop: a transition.
 */
export function quadPlane(): RobotSpecInput {
  const motor = (n: number, at: V, ccw: boolean): Part[] => [
    { id: `motor${n}`, part: "motor-2212", at, link: { motor: `esc${n}`, driver: `esc${n}` } },
    {
      id: `prop${n}`,
      part: ccw ? "prop-1045-ccw" : "prop-1045",
      mount: { to: `motor${n}`, onto: "prop", snap: "hub" },
    },
  ];
  const y = 0.04;
  const parts: Part[] = [
    { id: "pod", part: "fuselage-plane", at: [0.1, 0, 0] },
    { id: "wing", part: "wing-vtol-1200", at: [0.0, y, 0], rot: [0, 0, 2] },
    { id: "aileron-left", part: "surface-aileron", at: [-0.12, y, -0.42] },
    { id: "aileron-right", part: "surface-aileron", at: [-0.12, y, 0.42] },
    { id: "tail", part: "tail-vtol", at: [-0.45, y - 0.012, 0], rot: [0, 0, -1] },
    { id: "elevator", part: "surface-elevator", at: [-0.705, y, 0], rot: [0, 0, 0] },
    { id: "fin-l", part: "tail-v-fin", at: [-0.65, y, -0.25] },
    { id: "fin-r", part: "tail-v-fin", at: [-0.65, y, 0.25] },
    { id: "skids", part: "landing-skids-450", at: [0, 0.0, 0] },
    ...motor(1, [0.25, y + 0.005, 0.25], true),
    ...motor(2, [-0.25, y + 0.005, 0.25], false),
    ...motor(3, [-0.25, y + 0.005, -0.25], true),
    ...motor(4, [0.25, y + 0.005, -0.25], false),
    {
      id: "motor5",
      part: "motor-2212",
      at: [-0.36, 0.0, 0],
      rot: [0, 0, -90],
      link: { motor: "esc5", driver: "esc5" },
    },
    { id: "prop5", part: "prop-9060", mount: { to: "motor5", onto: "prop", snap: "hub" } },
    { id: "pack", part: "battery-lipo-4s-1500", at: [0.12, -0.01, 0] },
    { id: "servo-ail", part: "servo-sg90", at: [0.0, y - 0.01, 0.05], link: { motor: "servo1" } },
    { id: "servo-ele", part: "servo-sg90", at: [-0.1, 0.0, 0.02], link: { motor: "servo2" } },
    ...avionics([0.0, 0.0, 0], true),
  ];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Quad-plane VTOL",
    bodies: [{ id: "pod", parts }],
    joints: [],
    sensors: sensors(true, true, [0.0, 0.0, 0]),
    battery: { part: "pack" },
    aero: {
      surfaces: [
        { part: "aileron-left", wing: "wing", servo: "servo-ail", sign: 1 },
        { part: "aileron-right", wing: "wing", servo: "servo-ail", sign: -1 },
        { part: "elevator", wing: "tail", servo: "servo-ele", sign: -1 },
      ],
      rotorHeads: [],
    },
  };
}
