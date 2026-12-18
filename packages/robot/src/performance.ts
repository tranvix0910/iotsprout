import {
  NOMINAL_CELL_VOLTS,
  type BatteryParams,
  type BrushlessParams,
  type PropParams,
} from "./params";
import { placeParts, robotMass, type PlacedPart } from "./mass";
import { robotSpec, type RobotSpec, type RobotSpecInput } from "./spec";

/** Standard gravity, m/s². */
export const G = 9.80665;
/** ISA sea-level air density, kg/m³. */
export const AIR_DENSITY = 1.225;

/** Usable share of a pack's capacity before the cut-off voltage (common LiPo practice: 80%). */
export const USABLE_CAPACITY = 0.8;

/**
 * Static thrust of a propeller on a brushless motor at full throttle, from the motor's KV and
 * the pack voltage (McCormick, "Aerodynamics, Aeronautics and Flight Mechanics", ch. 6):
 *
 *   n  = KV · V · η_load / 60        rev/s under load (η_load ≈ 0.8 of the no-load speed)
 *   T  = C_T · ρ · n² · D⁴
 *   P  = C_P · ρ · n³ · D⁵           shaft power
 *   I  = P / (V · η_motor)           current, capped at the motor's limit (η_motor ≈ 0.8)
 *
 * When the current cap binds, n is lowered until P matches the capped power.
 */
export function propThrust(
  motor: BrushlessParams,
  prop: PropParams,
  volts: number,
  rho = AIR_DENSITY,
): { thrust: number; current: number; rps: number } {
  const ETA_LOAD = 0.8,
    ETA_MOTOR = 0.8;
  let n = (motor.kv * volts * ETA_LOAD) / 60;
  const power = (rps: number) => prop.cp * rho * rps ** 3 * prop.diameter ** 5;
  let current = power(n) / (volts * ETA_MOTOR);
  if (current > motor.maxCurrent) {
    n = Math.cbrt((motor.maxCurrent * volts * ETA_MOTOR) / (prop.cp * rho * prop.diameter ** 5));
    current = motor.maxCurrent;
  }
  return { thrust: prop.ct * rho * n * n * prop.diameter ** 4, current, rps: n };
}

/**
 * Current one rotor draws to make `thrust` newtons, by momentum theory: ideal hover power
 * P = T^1.5 / √(2ρA), divided by the figure of merit (≈ 0.6 for small props) and the motor
 * efficiency (≈ 0.8) (Leishman, "Principles of Helicopter Aerodynamics", ch. 2).
 */
export function hoverCurrent(
  thrust: number,
  prop: PropParams,
  volts: number,
  rho = AIR_DENSITY,
): number {
  const FIGURE_OF_MERIT = 0.6,
    ETA_MOTOR = 0.8;
  const area = (Math.PI * prop.diameter ** 2) / 4;
  const ideal = thrust ** 1.5 / Math.sqrt(2 * rho * area);
  return ideal / (FIGURE_OF_MERIT * ETA_MOTOR * volts);
}

export const nominalVolts = (b: BatteryParams) => b.cells * NOMINAL_CELL_VOLTS[b.chemistry];

/** The pack that feeds the motors, from `spec.battery` (a battery part or params). */
export function robotBattery(
  spec: RobotSpec,
  placed = placeParts(spec),
): BatteryParams | undefined {
  if (spec.battery?.params) return spec.battery.params;
  const want = spec.battery?.part;
  return want === undefined ? undefined : placed.find((p) => p.instance.id === want)?.def.battery;
}

export interface Rotor {
  motor: PlacedPart;
  prop: PlacedPart;
}

/**
 * Pairs each brushless motor with the propeller mounted on it (a prop whose mount is on the
 * motor), or failing that the nearest unpaired prop.
 */
export function rotors(placed: PlacedPart[]): Rotor[] {
  const props = placed.filter((p) => p.def.prop && !p.def.brushless);
  const used = new Set<string>();
  const out: Rotor[] = [];
  for (const motor of placed.filter((p) => p.def.brushless && !p.def.prop)) {
    let prop = props.find(
      (p) => !used.has(p.instance.id) && p.instance.mount?.to === motor.instance.id,
    );
    prop ??= props
      .filter((p) => !used.has(p.instance.id))
      .sort((a, b) => dist(a, motor) - dist(b, motor))[0];
    if (!prop) continue;
    used.add(prop.instance.id);
    out.push({ motor, prop });
  }
  // A ducted fan is motor and prop in one part.
  for (const p of placed) if (p.def.brushless && p.def.prop) out.push({ motor: p, prop: p });
  return out;
}

const dist = (a: PlacedPart, b: PlacedPart) =>
  Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]);

export interface Performance {
  /** Total mass, kg. */
  mass: number;
  /** Weight, N. */
  weight: number;
  /** Pack nominal voltage, V (0 without a battery). */
  volts: number;
  /** Usable energy, Wh. */
  energyWh: number;
  /** Static thrust of all rotors and thrusters at full throttle, N (0 for ground robots). */
  maxThrust: number;
  /** maxThrust / weight; drones want ≥ 2 to climb and manoeuvre. */
  thrustToWeight: number;
  /** Current at hover (aircraft) or typical driving (ground robots), A. */
  current: number;
  /** Estimated run or flight time, minutes (Infinity when nothing draws current). */
  minutes: number;
  /** Which estimate `minutes` is. */
  mode: "hover" | "drive" | "idle";
  /** One line per assumption behind the numbers, for the stats panel. */
  notes: string[];
}

/**
 * Thrust-to-weight and run or flight time of a robot. Hover current comes from momentum theory
 * per rotor; ground robots assume each DC motor draws a third of its stall current and each
 * servo a quarter of its stall-torque current (≈ 0.5 A for small servos), plus each part's
 * `current`. Time = usable capacity / current.
 */
export function performance(input: RobotSpecInput | RobotSpec): Performance {
  const spec = robotSpec.parse(input);
  const placed = placeParts(spec);
  const { mass } = robotMass(spec);
  const weight = mass * G;
  const battery = robotBattery(spec, placed);
  const volts = battery ? nominalVolts(battery) : 0;
  const capacityAh = battery ? (battery.capacity / 1000) * USABLE_CAPACITY : 0;
  const notes: string[] = [];

  const rs = rotors(placed);
  const thrusters = placed.filter((p) => p.def.thruster);
  let maxThrust = 0;
  for (const r of rs)
    maxThrust += volts > 0 ? propThrust(r.motor.def.brushless!, r.prop.def.prop!, volts).thrust : 0;
  for (const t of thrusters) maxThrust += t.def.thruster!.forwardThrust;
  const idleCurrent = placed.reduce((s, p) => s + (p.def.current ?? 0), 0);

  let current: number, mode: Performance["mode"];
  if (rs.length > 0) {
    mode = "hover";
    const each = weight / rs.length;
    current =
      idleCurrent + rs.reduce((s, r) => s + hoverCurrent(each, r.prop.def.prop!, volts || 1), 0);
    notes.push(
      "Hover current from momentum theory, figure of merit 0.6, motor efficiency 0.8.",
      "Full-throttle thrust from C_T·ρ·n²·D⁴ at 80% of KV × pack voltage.",
    );
  } else {
    const motors = placed.filter((p) => p.def.motor);
    const servos = placed.filter((p) => p.def.servo);
    const drive = motors.reduce((s, p) => s + p.def.motor!.stallCurrent / 3, 0);
    const servoAmps = servos.length * 0.25;
    const thrusterAmps = thrusters.reduce((s, t) => s + t.def.thruster!.maxCurrent / 2, 0);
    current = idleCurrent + drive + servoAmps + thrusterAmps;
    mode = drive + servoAmps + thrusterAmps > 0 ? "drive" : "idle";
    notes.push(
      "Driving current: a third of each DC motor's stall current, 0.25 A per servo, half of each thruster's full current.",
    );
  }
  notes.push(`Uses ${USABLE_CAPACITY * 100}% of the pack capacity.`);
  const minutes =
    current > 0 && capacityAh > 0 ? (capacityAh / current) * 60 : current > 0 ? 0 : Infinity;
  return {
    mass,
    weight,
    volts,
    energyWh: capacityAh * volts,
    maxThrust,
    thrustToWeight: weight > 0 ? maxThrust / weight : 0,
    current,
    minutes,
    mode,
    notes,
  };
}
