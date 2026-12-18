import { z } from "zod";

/*
 * Provisional, minimal RobotSpec: a box chassis, driven wheels and casters. It exists so the
 * world can be built and tested before packages/robot (T15.4) lands. The robot-schema track owns
 * the full schema; when it lands, map its RobotSpec onto this one (or replace this file) and keep
 * the field meanings below.
 *
 * Frames: the world is y-up (as in three.js). The robot's body frame has +x forward, +y up and
 * +z to the robot's right. Lengths are metres, masses kilograms, angles degrees in specs.
 */

const finite = z.number().finite();
const positive = finite.positive();
export const vec3 = z.tuple([finite, finite, finite]);

/**
 * A DC gear motor at its output shaft. Values come from the motor's datasheet at `ratedVolts`;
 * see forces/dcMotor.ts for the model.
 */
export const dcMotorParams = z.object({
  ratedVolts: positive,
  /** Output shaft speed with no load at ratedVolts, rad/s. */
  noLoadSpeed: positive,
  /** Output shaft torque with the shaft held still at ratedVolts, N·m. */
  stallTorque: positive,
  /** Current with the shaft held still at ratedVolts, A. */
  stallCurrent: positive,
});
export type DcMotorParams = z.infer<typeof dcMotorParams>;

export const batteryParams = z.object({
  chemistry: z.enum(["liion", "lipo", "nimh", "alkaline"]),
  cells: z.number().int().min(1).max(12),
  /** Capacity in mAh. */
  capacity: positive.max(1e6),
  /** Internal resistance of the whole pack, ohms. */
  internalResistance: finite.min(0).max(100),
  /** State of charge at the start, 0–1. */
  charge: finite.min(0).max(1).default(1),
});
export type BatteryParams = z.input<typeof batteryParams>;

const id = z.string().min(1).max(64);

export const wheelSpec = z.object({
  id,
  /** Centre of the wheel in the chassis frame. */
  position: vec3,
  radius: positive.max(5),
  width: positive.max(5),
  mass: positive.max(1000),
  /** Tyre friction coefficient against the floor. */
  friction: finite.min(0).max(5).default(1),
  /**
   * The motor driving this wheel and the actuator id its commands arrive on (world.setInput).
   * Positive commands drive the robot forward on every wheel; the bridge maps the real wiring.
   */
  motor: z.object({ actuator: id, params: dcMotorParams }).optional(),
});

export const casterSpec = z.object({
  id,
  /** Centre of the ball in the chassis frame. */
  position: vec3,
  radius: positive.max(5),
});

/**
 * Where a sensor sits on the robot and which circuit part (sim-core device model) it feeds.
 * The sensor bridge (sensors/bridge.ts) reads the world for each mount and sets the device's
 * inputs. `position` is in the chassis frame; `yaw` turns the sensor about +y (0 faces forward,
 * positive to the left) and `pitch` tilts it (positive up, −90 looks straight down).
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
  ]),
  position: vec3.default([0, 0, 0]),
  yaw: finite.min(-360).max(360).default(0),
  pitch: finite.min(-90).max(90).default(0),
  /** Encoder: the wheel it counts. */
  wheel: id.optional(),
  /** Line sensors: eyes across the robot, sensor 1 on the left, and their spacing in m. */
  eyes: z.number().int().min(1).max(16).optional(),
  spacing: positive.max(0.2).optional(),
  /** Bumper: full size of the contact box, m. */
  size: z.tuple([positive.max(2), positive.max(2), positive.max(2)]).optional(),
  /** Noise scale: 0 for exact readings, 1 for the defaults in sensors/bridge.ts. */
  noise: finite.min(0).max(10).default(1),
});
export type SensorMount = z.output<typeof sensorMount>;

export const robotSpec = z.object({
  version: z.literal(1),
  chassis: z.object({
    /** Full size of the chassis box: length (x), height (y), width (z). */
    size: z.tuple([positive.max(20), positive.max(20), positive.max(20)]),
    mass: positive.max(10000),
  }),
  wheels: z.array(wheelSpec).max(32).default([]),
  casters: z.array(casterSpec).max(8).default([]),
  /** Feeds every motor. Without one, motors see their rated voltage. */
  battery: batteryParams.optional(),
  /** Sensors fed from the world (T15.3). */
  sensors: z.array(sensorMount).max(32).default([]),
});
export type RobotSpec = z.output<typeof robotSpec>;
export type RobotSpecInput = z.input<typeof robotSpec>;

/** Yellow 1:48 "TT" gear motor, typical datasheet values at 6 V (200 rpm, 0.8 kgf·cm, 1.5 A). */
export const TT_MOTOR: DcMotorParams = {
  ratedVolts: 6,
  noLoadSpeed: (200 * 2 * Math.PI) / 60,
  stallTorque: 0.8 * 0.0980665,
  stallCurrent: 1.5,
};

/** A small 2WD car: two TT motors with 65 mm wheels in front of a rear caster. */
export function twoWheelCar(battery?: BatteryParams): RobotSpecInput {
  return {
    version: 1,
    chassis: { size: [0.2, 0.03, 0.12], mass: 0.4 },
    wheels: [
      {
        id: "left",
        position: [0.04, -0.01, -0.075],
        radius: 0.0325,
        width: 0.026,
        mass: 0.03,
        motor: { actuator: "left", params: TT_MOTOR },
      },
      {
        id: "right",
        position: [0.04, -0.01, 0.075],
        radius: 0.0325,
        width: 0.026,
        mass: 0.03,
        motor: { actuator: "right", params: TT_MOTOR },
      },
    ],
    casters: [{ id: "caster", position: [-0.07, -0.0325, 0], radius: 0.01 }],
    battery,
  };
}
