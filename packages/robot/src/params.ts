import { z } from "zod";

/*
 * Datasheet parameters of actuators and power sources. The world's force models
 * (packages/world/src/forces) read these; the catalog fills them from datasheets.
 */

const finite = z.number().finite();
const positive = finite.positive();

/**
 * A DC gear motor at its output shaft, from four datasheet numbers at `ratedVolts`. See
 * packages/world/src/forces/dcMotor.ts for the model.
 */
export const dcMotorParams = z.object({
  ratedVolts: positive.max(100),
  /** Output shaft speed with no load at ratedVolts, rad/s. */
  noLoadSpeed: positive.max(1e5),
  /** Output shaft torque with the shaft held still at ratedVolts, N·m. */
  stallTorque: positive.max(1e3),
  /** Current with the shaft held still at ratedVolts, A. */
  stallCurrent: positive.max(1e3),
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

/** Nominal cell voltage per chemistry (datasheet "nominal voltage"). */
export const NOMINAL_CELL_VOLTS: Record<BatteryParams["chemistry"], number> = {
  liion: 3.6,
  lipo: 3.7,
  nimh: 1.2,
  alkaline: 1.5,
};

/** A hobby position servo; see packages/world/src/forces/servo.ts. */
export interface ServoParams {
  minPulseUs: number;
  maxPulseUs: number;
  /** Mechanical travel in degrees. */
  range: number;
  /** Seconds per 60° of travel (datasheet speed rating). */
  secondsPer60: number;
  /** Stall torque, N·m. */
  stallTorque: number;
}

/** A stepper motor; see packages/world/src/forces/stepper.ts. */
export interface StepperParams {
  /** Full steps per output revolution. */
  stepsPerRev: number;
  /** Holding torque at the output, N·m. */
  holdingTorque: number;
}

/** An outrunner brushless motor for propellers. */
export interface BrushlessParams {
  /** Speed constant, rpm per volt with no load. */
  kv: number;
  /** Continuous current limit, A. */
  maxCurrent: number;
  /** Winding resistance, ohms. */
  resistance: number;
}

/**
 * A fixed-pitch propeller. Static thrust T = C_T·ρ·n²·D⁴ and shaft power P = C_P·ρ·n³·D⁵ with n in
 * rev/s and D in metres (McCormick, "Aerodynamics, Aeronautics and Flight Mechanics", ch. 6).
 */
export interface PropParams {
  /** Diameter, m. */
  diameter: number;
  /** Pitch, m. */
  pitch: number;
  /** Static thrust coefficient. */
  ct: number;
  /** Static power coefficient. */
  cp: number;
  /**
   * Turns counter-clockwise seen from above (a "reverse" or "R" prop). Default clockwise. The
   * frame feels the opposite twist, which is what a multirotor yaws with.
   */
  ccw?: boolean;
}

/**
 * A lighter-than-air gas envelope (a blimp's bag). The world's envelope model
 * (packages/world forces/envelope.ts) lifts it with (ρ_air − ρ_gas)·g·V at its centre and damps
 * its turning with the cross-flow drag of a slender body.
 */
export interface EnvelopeParams {
  /** Gas volume, m³. */
  volume: number;
  /** Gas density, kg/m³ (helium at 15 °C: 0.169). */
  gasDensity: number;
  /** Length along the part's x axis and largest diameter, m. */
  length: number;
  diameter: number;
}

/** A water thruster (motor, propeller and duct as one unit), from its bollard-pull figures. */
export interface ThrusterParams {
  /** Thrust at full forward command, N. */
  forwardThrust: number;
  /** Thrust at full reverse command, N (props are less efficient backwards). */
  reverseThrust: number;
  /** Current at full command, A. */
  maxCurrent: number;
}

/** Lift and drag data of a wing or tail surface (thin-airfoil theory, Anderson ch. 4–5). */
export interface WingParams {
  /** Planform area, m². */
  area: number;
  /** Span, m. */
  span: number;
  /** Lift-curve slope per radian (≈ 2π·AR/(AR+2) for a finite wing). */
  clAlpha: number;
  /** Stall angle of attack, degrees. */
  stallDeg: number;
  /** Zero-lift drag coefficient. */
  cd0: number;
}

/** A movable control surface (aileron, elevator, rudder, elevon) on a wing or tail. */
export interface SurfaceParams {
  area: number;
  /** Largest deflection either way, degrees. */
  maxDeflection: number;
}

/** A helicopter rotor head: blades, radius and collective range. */
export interface RotorHeadParams {
  blades: number;
  /** Blade tip radius, m. */
  radius: number;
  /** Blade chord, m. */
  chord: number;
  /** Collective pitch range, degrees. */
  collective: [number, number];
}
