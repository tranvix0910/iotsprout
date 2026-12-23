import { ROBOT_SPEC_VERSION, type RobotSpecInput } from "./spec";

/*
 * Multirotor sample robots (plan 3.5, T15.21), built from catalog parts. Every rotor is a
 * brushless motor with a propeller mounted on it; the motor links to the ESC on the canvas that
 * drives it (`link.driver`, e.g. "esc1"), and the world's rotor model reads that ESC's throttle.
 *
 * Rotor numbering follows the common hobby convention seen from above, nose toward +x:
 * quad X: 1 front right (CCW), 2 rear left (CCW)... see each builder; the starters' sketches
 * use exactly these numbers. A prop marked "-ccw" turns counter-clockwise seen from above and
 * twists the frame clockwise, so diagonal pairs spin the same way and the twists cancel.
 *
 * Frames: +x forward (nose), +y up, +z right. Roll is about x, pitch about z.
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

/** A motor at `at` with its prop on top, linked to ESC `esc` on the canvas. */
function rotor(n: number, motor: string, prop: string, at: V, esc: string): Part[] {
  return [
    { id: `motor${n}`, part: motor, at, link: { motor: esc, driver: esc } },
    { id: `prop${n}`, part: prop, mount: { to: `motor${n}`, onto: "prop", snap: "hub" } },
  ];
}

/** Position of motor mount i (0-based) of a frame part: polygon(n, r, phase). */
function mountAt(n: number, r: number, phaseDeg: number, i: number, y = 0.002): V {
  const a = ((phaseDeg + (360 * i) / n) * Math.PI) / 180;
  return [r * Math.cos(a), y, r * Math.sin(a)];
}

/**
 * D1, the single-axis test rig: a 400 mm bar on a bearing 300 mm above a heavy stand, two 1104
 * motors with 3" props at the ends (left on ESC "esc1", right on "esc2") and an MPU6050 at the
 * pivot ("imu1"), and a 5 g clip near the right end. The bar rolls about x: more thrust on the
 * right motor (+z) tips the left end down. Stops at ±45° stand for the bar hitting the stand.
 * Powered from a 2S pack in the stand.
 */
export function gimbalRig(): RobotSpecInput {
  // The bar is the root body: the IMU, the telemetry and the grader's tilt rules all read it.
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Single-axis test rig",
    bodies: [
      {
        id: "bar",
        at: [0, 0.3, 0],
        parts: [
          // The bar's long axis is x in the part; turn it to lie along z (left-right).
          { id: "bar", part: "rig-gimbal", rot: [0, 90, 0] },
          { id: "imu", part: "module-mpu6050", at: [0, 0.005, 0], link: { sensor: "imu1" } },
          ...rotor(1, "motor-1104", "prop-3020", [0, 0.005, -0.18], "esc1"),
          ...rotor(2, "motor-1104", "prop-3020-ccw", [0, 0.005, 0.18], "esc2"),
        ],
        // A 5 g clip near the right end: a real rig is never perfectly balanced, and this gives
        // the controller something to fight (left alone, the bar tips right).
        custom: [{ shape: "box", size: [0.01, 0.01, 0.01], at: [0, 0.01, 0.15], mass: 0.005 }],
      },
      {
        id: "stand",
        parts: [
          { id: "stand", part: "rig-gimbal-stand" },
          { id: "pack", part: "battery-lipo-2s-1000", at: [0.1, 0.027, 0] },
          { id: "nano", part: "board-nano", at: [-0.08, 0.02, 0] },
        ],
      },
    ],
    joints: [
      {
        id: "pivot",
        type: "revolute",
        parent: "bar",
        child: "stand",
        anchor: [0, 0.3, 0],
        axis: [1, 0, 0],
        limits: [-45, 45],
      },
    ],
    // Sensor positions are relative to the root body's origin.
    sensors: [{ part: "imu1", kind: "imu", position: [0, 0.005, 0] }],
    battery: { part: "pack" },
  };
}

export interface QuadOptions {
  /** Add a downward VL53L0X ("tof1") and a BMP280 ("baro1"). */
  altitude?: boolean;
  /** Add a NEO-6M GPS ("gps1") and a QMC5883L compass ("compass1"). */
  gps?: boolean;
  /**
   * Noise scale of the GPS mount: 1 is the NEO-6M's 2.5 m CEP; 0.04 (10 cm) stands for an
   * RTK-corrected fix, which flying through 1.2 m gates needs.
   */
  gpsNoise?: number;
  /** Add a release servo ("servo1") with a 100 g parcel hanging under the frame. */
  parcel?: boolean;
  name?: string;
}

/**
 * D3/D4/D12, a 450 mm X quadcopter (F450 frame, 2212 920 Kv motors, 10" props, 3S 2200 mAh)
 * with an MPU6050 ("imu1") on landing skids. Motors, seen from above with the nose at +x:
 *
 *   4 (front left, CW)     1 (front right, CCW)        ESCs esc4, esc1
 *   3 (rear left, CCW)     2 (rear right, CW)          ESCs esc3, esc2
 *
 * Options add the altitude sensors (D4), GPS and compass (D4), and the parcel release (D12).
 */
export function quad450(o: QuadOptions = {}): RobotSpecInput {
  const r = 0.225;
  // frame-quad-450 has mounts at 45°, 135°, 225°, 315° (x forward, z right).
  const fr = mountAt(4, r, 45, 0); // +x +z: front right
  const fl = mountAt(4, r, 45, 3); // +x −z
  const rl = mountAt(4, r, 45, 2);
  const rr = mountAt(4, r, 45, 1);
  const parts: Part[] = [
    { id: "frame", part: "frame-quad-450" },
    { id: "skids", part: "landing-skids-450", at: [0, -0.0015, 0] },
    ...rotor(1, "motor-2212", "prop-1045-ccw", fr, "esc1"),
    ...rotor(2, "motor-2212", "prop-1045", rr, "esc2"),
    ...rotor(3, "motor-2212", "prop-1045-ccw", rl, "esc3"),
    ...rotor(4, "motor-2212", "prop-1045", fl, "esc4"),
    { id: "pack", part: "battery-lipo-3s-2200", at: [0, 0.0135, 0] },
    { id: "nano", part: "board-nano", at: [0.07, 0.0015, 0] },
    { id: "imu", part: "module-mpu6050", at: [0, 0.0255, 0], link: { sensor: "imu1" } },
  ];
  const sensors: RobotSpecInput["sensors"] = [
    { part: "imu1", kind: "imu", position: [0, 0.0255, 0] },
  ];
  if (o.altitude) {
    // The ToF looks straight down from under the centre plate.
    parts.push(
      {
        id: "tof",
        part: "sensor-tof",
        at: [0.03, -0.008, 0],
        rot: [0, 0, -90],
        link: { sensor: "tof1" },
      },
      { id: "baro", part: "module-bmp280", at: [-0.03, 0.0015, 0.04], link: { sensor: "baro1" } },
    );
    sensors.push(
      { part: "tof1", kind: "tof", position: [0.03, -0.015, 0], pitch: -90 },
      { part: "baro1", kind: "barometer", position: [-0.03, 0.007, 0.04] },
    );
  }
  if (o.gps) {
    parts.push(
      { id: "gps", part: "sensor-gps", at: [-0.06, 0.004, 0], link: { sensor: "gps1" } },
      {
        id: "compass",
        part: "sensor-compass",
        at: [-0.06, 0.01, -0.04],
        link: { sensor: "compass1" },
      },
    );
    sensors.push(
      { part: "gps1", kind: "gps", position: [-0.06, 0.008, 0], noise: o.gpsNoise ?? 1 },
      { part: "compass1", kind: "compass", position: [-0.06, 0.01, -0.04] },
    );
  }
  const bodies: RobotSpecInput["bodies"] = [{ id: "frame", parts }];
  const joints: RobotSpecInput["joints"] = [];
  if (o.parcel) {
    parts.push(
      {
        id: "release-servo",
        part: "servo-sg90",
        at: [0, -0.013, -0.03],
        link: { motor: "servo1" },
      },
      { id: "hook", part: "release-payload", at: [0, -0.008, 0] },
    );
    // The parcel hangs 55 mm under the plate, inside the skids, on a joint the hook opens.
    bodies.push({
      id: "parcel",
      at: [0, -0.06, 0],
      parts: [{ id: "parcel", part: "payload-parcel" }],
    });
    joints.push({
      id: "hook",
      type: "fixed",
      parent: "frame",
      child: "parcel",
      anchor: [0, -0.028, 0],
      // Servo.h write(150) or more (about 2010 µs) opens the hook.
      release: { input: "servo1", above: 1900 },
    });
  }
  return {
    version: ROBOT_SPEC_VERSION,
    name: o.name ?? "450 mm X quadcopter",
    bodies,
    joints,
    sensors,
    battery: { part: "pack" },
  };
}

/**
 * D6, a 550 mm hexacopter (2212 motors, 10" props, 4S 1500 mAh) with an MPU6050, a downward
 * VL53L0X and a BMP280. Motors 1–6 run clockwise round the frame from the front-right arm
 * (+30°), seen from above; odd motors spin CCW, even CW (ESCs esc1–esc6). Opposite motors
 * (1 and 4, 2 and 5, 3 and 6) spin opposite ways, so losing any one leaves a frame that can
 * still balance roll and pitch by giving up yaw.
 */
export function hexa550(): RobotSpecInput {
  const parts: Part[] = [
    { id: "frame", part: "frame-hexa-550" },
    { id: "skids", part: "landing-skids-450", at: [0, -0.0015, 0] },
  ];
  for (let i = 0; i < 6; i++) {
    const at = mountAt(6, 0.275, 30, i);
    parts.push(
      ...rotor(i + 1, "motor-2212", i % 2 === 0 ? "prop-1045-ccw" : "prop-1045", at, `esc${i + 1}`),
    );
  }
  parts.push(
    { id: "pack", part: "battery-lipo-4s-1500", at: [0, 0.019, 0] },
    { id: "nano", part: "board-nano", at: [0.07, 0.0015, 0] },
    { id: "imu", part: "module-mpu6050", at: [0, 0.0375, 0], link: { sensor: "imu1" } },
    {
      id: "tof",
      part: "sensor-tof",
      at: [0.03, -0.008, 0],
      rot: [0, 0, -90],
      link: { sensor: "tof1" },
    },
  );
  return {
    version: ROBOT_SPEC_VERSION,
    name: "550 mm hexacopter",
    bodies: [{ id: "frame", parts }],
    sensors: [
      { part: "imu1", kind: "imu", position: [0, 0.0375, 0] },
      { part: "tof1", kind: "tof", position: [0.03, -0.015, 0], pitch: -90 },
    ],
    battery: { part: "pack" },
  };
}

/**
 * D5, a Y3 tricopter: two 2212 front motors (left CW on esc1, right CCW on esc2) and a tail
 * motor (CCW, esc3) on an MG90S ("servo1") that tilts it about the boom (x) to yaw. Tilting the
 * tail thrust sideways cancels the unbalanced torque of the three props and steers the nose.
 * An MPU6050 ("imu1") and a downward VL53L0X ("tof1") under the centre plate.
 */
export function tricopter(): RobotSpecInput {
  const tail: V = [-0.2, 0.002, 0];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Y3 tricopter",
    bodies: [
      {
        id: "frame",
        parts: [
          { id: "frame", part: "frame-tri" },
          { id: "skids", part: "landing-skids-450", at: [0.02, -0.0015, 0] },
          ...rotor(1, "motor-2212", "prop-1045", [0.156, 0.002, -0.09], "esc1"),
          ...rotor(2, "motor-2212", "prop-1045-ccw", [0.156, 0.002, 0.09], "esc2"),
          {
            id: "tail-servo",
            part: "servo-mg90s",
            at: [-0.2, -0.012, 0],
            rot: [0, 0, 90],
            link: { motor: "servo1" },
          },
          { id: "pack", part: "battery-lipo-3s-2200", at: [0.03, 0.0135, 0] },
          { id: "nano", part: "board-nano", at: [0.07, -0.007, 0] },
          { id: "imu", part: "module-mpu6050", at: [0.03, 0.0255, 0], link: { sensor: "imu1" } },
          {
            id: "tof",
            part: "sensor-tof",
            at: [0.06, -0.008, 0],
            rot: [0, 0, -90],
            link: { sensor: "tof1" },
          },
        ],
      },
      {
        id: "tail",
        at: tail,
        parts: rotor(3, "motor-2212", "prop-1045-ccw", [0, 0.002, 0], "esc3"),
      },
    ],
    joints: [
      {
        id: "tail-tilt",
        type: "revolute",
        parent: "frame",
        child: "tail",
        anchor: tail,
        axis: [1, 0, 0],
        limits: [-40, 40],
        drive: { motor: "tail-servo", input: "servo1" },
      },
    ],
    sensors: [
      { part: "imu1", kind: "imu", position: [0.03, 0.0255, 0] },
      { part: "tof1", kind: "tof", position: [0.06, -0.015, 0], pitch: -90 },
    ],
    battery: { part: "pack" },
  };
}

/**
 * D7, a coaxial drone: one tube with a 2212 + 10" prop on top (CCW, esc1) and one hanging
 * below (CW, esc2). Both push up; running one faster than the other yaws the frame, since
 * their twists no longer cancel. The lower motor sits on a two-axis gimbal: an MG90S
 * ("servo1") tilts it about x (roll), a second ("servo2") about z (pitch). Tilting the lower
 * thrust off the centre of mass is how it leans (thrust vectoring). An MPU6050 ("imu1") and a
 * downward VL53L0X ("tof1") are on the tube.
 */
export function coaxial(): RobotSpecInput {
  // The gimbal pivots just under the tube; the lower motor hangs from it, upside down.
  const pivot: V = [0, -0.005, 0];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Coaxial drone",
    bodies: [
      {
        id: "frame",
        parts: [
          { id: "body", part: "frame-coax", at: [0, 0.06, 0] },
          { id: "skids", part: "landing-skids-450", at: [0, 0.0, 0] },
          ...rotor(1, "motor-2212", "prop-1045-ccw", [0, 0.122, 0], "esc1"),
          // The pack stands up inside the tube, on the axis, so the drone does not lean.
          { id: "pack", part: "battery-lipo-3s-2200", at: [0, 0.06, 0], rot: [0, 0, 90] },
          // The IMU lies flat on a shelf on the side of the tube, X to the nose, like a flight
          // controller board, so the sketch reads it the same way as on the quads.
          {
            id: "imu",
            part: "module-mpu6050",
            at: [0, 0.05, -0.04],
            link: { sensor: "imu1" },
          },
          {
            id: "tof",
            part: "sensor-tof",
            at: [0.032, -0.008, 0],
            rot: [0, 0, -90],
            link: { sensor: "tof1" },
          },
          { id: "nano", part: "board-nano", at: [0, 0.05, 0.032], rot: [90, 0, 0] },
          {
            id: "roll-servo",
            part: "servo-mg90s",
            at: [0, 0.01, 0.034],
            link: { motor: "servo1" },
          },
          {
            id: "pitch-servo",
            part: "servo-mg90s",
            at: [0, 0.01, -0.034],
            link: { motor: "servo2" },
          },
        ],
      },
      {
        id: "gimbal",
        at: pivot,
        parts: [],
        // The gimbal's cross between the two servo axes (it does not touch anything).
        custom: [
          {
            shape: "box",
            size: [0.04, 0.004, 0.004],
            mass: 0.006,
            color: "#7f8c8d",
            collide: false,
          },
        ],
      },
      {
        id: "lower",
        at: pivot,
        parts: [
          // The lower motor hangs upside down under the gimbal; its prop still pushes up.
          {
            id: "motor2",
            part: "motor-2212",
            at: [0, 0.003, 0],
            rot: [180, 0, 0],
            link: { motor: "esc2", driver: "esc2" },
          },
          { id: "prop2", part: "prop-1045", at: [0, -0.035, 0] },
        ],
      },
    ],
    joints: [
      {
        id: "gimbal-roll",
        type: "revolute",
        parent: "frame",
        child: "gimbal",
        anchor: pivot,
        axis: [1, 0, 0],
        limits: [-25, 25],
        drive: { motor: "roll-servo", input: "servo1" },
      },
      {
        id: "gimbal-pitch",
        type: "revolute",
        parent: "gimbal",
        child: "lower",
        anchor: pivot,
        axis: [0, 0, 1],
        limits: [-25, 25],
        drive: { motor: "pitch-servo", input: "servo2" },
      },
    ],
    sensors: [
      { part: "imu1", kind: "imu", position: [0, 0.05, -0.04] },
      { part: "tof1", kind: "tof", position: [0.032, -0.015, 0], pitch: -90 },
    ],
    battery: { part: "pack" },
  };
}

/**
 * D2, an indoor blimp: a 1.2 m helium envelope (0.13 m³, lifts 137 g) with a gondola under it.
 * The gondola carries a Nano, a 1S pack, an MPU6050 ("imu1"), a QMC5883L compass ("compass1")
 * and a downward VL53L0X ("tof1"); two 1104 motors with 3" props push it, one each side, on a
 * tube an SG90 ("servo1") tilts about the sideways axis (z): at 90° (straight up) they lift, at
 * 0° they push forward along +x. Left motor on ESC "esc1", right on "esc2".
 *
 * Trimmed about 3 g heavy, as indoor blimps are flown, so it settles slowly when the motors
 * stop. Forward thrust together, steering by running one side faster (differential thrust),
 * height by tilting the thrust up or down.
 */
export function blimp(): RobotSpecInput {
  // The thrust tube's pivot sits under the gondola, its axis along z.
  const pivot: V = [0, -0.27, 0];
  return {
    version: ROBOT_SPEC_VERSION,
    name: "Indoor blimp",
    bodies: [
      {
        id: "hull",
        at: [0, 0.45, 0],
        parts: [
          { id: "envelope", part: "envelope-blimp" },
          { id: "pack", part: "battery-lipo-1s-500", at: [0.02, -0.244, 0] },
          { id: "nano", part: "board-nano", at: [-0.035, -0.236, 0] },
          {
            id: "imu",
            part: "module-mpu6050",
            at: [0.03, -0.236, 0.015],
            link: { sensor: "imu1" },
          },
          {
            id: "compass",
            part: "sensor-compass",
            at: [-0.03, -0.236, -0.015],
            link: { sensor: "compass1" },
          },
          {
            id: "tof",
            part: "sensor-tof",
            at: [0.05, -0.245, 0],
            rot: [0, 0, -90],
            link: { sensor: "tof1" },
          },
          {
            id: "tilt-servo",
            part: "servo-sg90",
            at: [0, -0.255, 0.03],
            link: { motor: "servo1" },
          },
        ],
      },
      {
        id: "thrusters",
        at: [0, 0.45 + pivot[1], 0],
        parts: [
          ...rotor(1, "motor-1104", "prop-3020", [0, 0, -0.16], "esc1"),
          ...rotor(2, "motor-1104", "prop-3020-ccw", [0, 0, 0.16], "esc2"),
        ],
        // The carbon tube between the motors.
        custom: [
          {
            shape: "cylinder",
            radius: 0.003,
            height: 0.3,
            rot: [90, 0, 0],
            mass: 0.004,
            color: "#2b2b2b",
          },
        ],
      },
    ],
    joints: [
      {
        id: "tilt",
        type: "revolute",
        parent: "hull",
        child: "thrusters",
        anchor: [0, 0.45 + pivot[1], 0],
        axis: [0, 0, 1],
        drive: { motor: "tilt-servo", input: "servo1" },
      },
    ],
    sensors: [
      { part: "imu1", kind: "imu", position: [0.03, -0.236, 0.015] },
      { part: "compass1", kind: "compass", position: [-0.03, -0.236, -0.015] },
      { part: "tof1", kind: "tof", position: [0.05, -0.25, 0], pitch: -90 },
    ],
    battery: { part: "pack" },
  };
}
