import { AIR } from "./air";
import { GRIPPERS, LINEAR, SERVOS, STEPPERS, STRUCTURE } from "./actuators";
import { CHASSIS, MOTORS, WHEELS } from "./ground";
import { ELECTRONICS, MOUNTS, POWER } from "./power";
import type { MechPart } from "./types";
import { WATER } from "./water";

export * from "./types";

/** Every mechanical part by id. */
export const MECH_PARTS: Readonly<Record<string, MechPart>> = Object.fromEntries(
  [
    ...CHASSIS,
    ...WHEELS,
    ...MOTORS,
    ...SERVOS,
    ...STEPPERS,
    ...STRUCTURE,
    ...GRIPPERS,
    ...LINEAR,
    ...AIR,
    ...WATER,
    ...POWER,
    ...ELECTRONICS,
    ...MOUNTS,
  ].map((p) => [p.id, p]),
);

export function mechPart(id: string): MechPart {
  const p = MECH_PARTS[id];
  if (!p) throw new Error(`Unknown mechanical part "${id}"`);
  return p;
}

/** The yellow TT gear motor's datasheet values (motor-tt), used by tests and samples. */
export const TT_MOTOR = mechPart("motor-tt").motor!;
