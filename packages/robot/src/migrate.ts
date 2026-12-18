import { z } from "zod";
import { vec3 } from "./geometry";
import { batteryParams, dcMotorParams } from "./params";
import {
  ROBOT_SPEC_VERSION,
  robotSpec,
  sensorMount,
  type RobotSpec,
  type RobotSpecInput,
} from "./spec";

/*
 * Upgrades saved robots to the current RobotSpec version. Each step takes the previous
 * version's JSON and returns the next; `migrateRobotSpec` runs the chain. Saved projects pass
 * through it on load (see `storedRobotSpec`), so old files keep opening.
 */

const finite = z.number().finite();
const positive = finite.positive();
const id = z.string().min(1).max(64);

/** Version 1: the provisional spec packages/world shipped with (one box chassis). */
export const robotSpecV1 = z.object({
  version: z.literal(1),
  chassis: z.object({
    size: z.tuple([positive.max(20), positive.max(20), positive.max(20)]),
    mass: positive.max(10000),
  }),
  wheels: z
    .array(
      z.object({
        id,
        position: vec3,
        radius: positive.max(5),
        width: positive.max(5),
        mass: positive.max(1000),
        friction: finite.min(0).max(5).default(1),
        motor: z.object({ actuator: id, params: dcMotorParams }).optional(),
      }),
    )
    .max(32)
    .default([]),
  casters: z
    .array(z.object({ id, position: vec3, radius: positive.max(5) }))
    .max(8)
    .default([]),
  battery: batteryParams.optional(),
  sensors: z.array(sensorMount).max(32).default([]),
});
export type RobotSpecV1 = z.input<typeof robotSpecV1>;

/** Any robot JSON this version can read. */
export type AnyRobotSpecInput = RobotSpecInput | RobotSpecV1;

/** v1 → v2: the box becomes a custom shape, each wheel a body on a driven revolute joint. */
function v1ToV2(raw: unknown): RobotSpecInput {
  const v1 = robotSpecV1.parse(raw);
  return {
    version: 2,
    bodies: [
      {
        id: "chassis",
        custom: [
          { shape: "box", size: v1.chassis.size, mass: v1.chassis.mass },
          // v1 casters were frictionless 5 g balls fixed to the chassis.
          ...v1.casters.map((c) => ({
            shape: "sphere" as const,
            radius: c.radius,
            at: c.position,
            mass: 0.005,
            friction: 0,
          })),
        ],
      },
      ...v1.wheels.map((w) => ({
        id: w.id,
        at: w.position,
        custom: [
          {
            shape: "cylinder" as const,
            radius: w.radius,
            height: w.width,
            rot: [90, 0, 0] as [number, number, number],
            mass: w.mass,
            friction: w.friction,
          },
        ],
      })),
    ],
    joints: v1.wheels.map((w) => ({
      id: w.id,
      type: "revolute" as const,
      parent: "chassis",
      child: w.id,
      anchor: w.position,
      axis: [0, 0, -1] as [number, number, number],
      drive: w.motor && { params: w.motor.params, input: w.motor.actuator },
    })),
    battery: v1.battery && { params: v1.battery },
    sensors: v1.sensors,
  };
}

const STEPS: Record<number, (raw: unknown) => unknown> = { 1: v1ToV2 };

/** Upgrades robot JSON of any known version to the current one (not yet validated). */
export function migrateRobotSpec(raw: unknown): unknown {
  let cur = raw;
  for (let guard = 0; guard < 16; guard++) {
    const v = (cur as { version?: unknown } | null)?.version;
    if (typeof v !== "number" || v >= ROBOT_SPEC_VERSION || !STEPS[v]) return cur;
    cur = STEPS[v](cur);
  }
  return cur;
}

/** The schema for robots read from storage: migrates, then validates. */
export const storedRobotSpec = z.preprocess(migrateRobotSpec, robotSpec);

/** Migrates and validates robot JSON of any known version. Throws a ZodError on bad input. */
export const parseRobotSpec = (raw: unknown): RobotSpec => storedRobotSpec.parse(raw);
