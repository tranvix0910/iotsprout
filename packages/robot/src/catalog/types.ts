import { bounds, primitive, type Primitive, type PrimitiveInput } from "../geometry";
import type { Vec3 } from "../math";
import type {
  BatteryParams,
  BrushlessParams,
  EnvelopeParams,
  DcMotorParams,
  FinParams,
  FoilParams,
  PropParams,
  RotorHeadParams,
  ServoParams,
  StepperParams,
  SurfaceParams,
  ThrusterParams,
  WingParams,
} from "../params";

export const CATEGORIES = [
  "chassis",
  "wheel",
  "motor",
  "servo",
  "stepper",
  "propulsion",
  "structure",
  "gripper",
  "linear",
  "frame",
  "aero",
  "marine",
  "power",
  "electronics",
  "mount",
] as const;
export type Category = (typeof CATEGORIES)[number];

/**
 * A point where another part attaches: position and outward normal in the part frame. Two
 * parts snap by putting their snap points together with the normals facing each other.
 */
export interface SnapPoint {
  id: string;
  at: Vec3;
  /** Unit outward normal. */
  normal: Vec3;
  /** What fits here, for the builder UI: a screw mount, a motor shaft, a servo horn... */
  kind: "mount" | "shaft" | "horn" | "axle" | "prop" | "sensor" | "hinge";
}

/** How a wheel touches the ground; the world picks its contact model from this. */
export interface WheelInfo {
  kind: "plain" | "tire" | "mecanum" | "omni" | "track" | "caster";
  radius: number;
  width: number;
  /** Tyre friction coefficient against a typical floor. */
  friction: number;
  /** Roller angle to the wheel axis, degrees (mecanum ±45, omni 90). */
  rollerAngle?: number;
  /**
   * Rolling resistance coefficient C_rr on a free (undriven) axle: a plane's wheels on grass
   * (about 0.1). The world brakes the axle with C_rr × the wheel's share of the weight.
   */
  rollingResistance?: number;
}

/** A mechanical part a learner can put on a robot. */
export interface MechPart {
  id: string;
  name: string;
  category: Category;
  /** Total mass, kg (datasheet or vendor listing). */
  mass: number;
  /** Outer size along x, y, z, m: the bounds of `geometry` (computed). */
  size: Vec3;
  /** Shape in the part frame, shared by the renderer and the colliders. */
  geometry: Primitive[];
  snaps: SnapPoint[];
  /** Where the numbers come from. */
  source: string;
  /** Collider friction for every primitive of the part (default 0.8). */
  friction?: number;
  wheel?: WheelInfo;
  motor?: DcMotorParams;
  servo?: ServoParams;
  stepper?: StepperParams;
  brushless?: BrushlessParams;
  prop?: PropParams;
  thruster?: ThrusterParams;
  battery?: BatteryParams;
  wing?: WingParams;
  surface?: SurfaceParams;
  rotorHead?: RotorHeadParams;
  envelope?: EnvelopeParams;
  /** Sail area, m². */
  sail?: { area: number };
  /** Lifting surface in water or air (keel, rudder blade, fin, sail). */
  foil?: FoilParams;
  /** Flapping tail fin. */
  fin?: FinParams;
  /**
   * Water drag coefficients along the part's x, y and z axes, on the part's bounding-box
   * faces (packages/world forces/buoyancy.ts). Default 1, a bluff body; a hull is much lower
   * along its length. Parts with a `foil` get their drag from the foil model instead.
   */
  hullDrag?: [number, number, number];
  /**
   * Air drag area C_D·A of a fuselage or pod, m² (packages/world aero.ts): it drags along the
   * relative wind at the part's origin. A robot with wings gets its parasite drag from these and
   * from the wings' C_D0 instead of the bluff-body drag of its bounding box.
   */
  dragArea?: number;
  /**
   * A tool that marks the world (T15.17): a pen draws while its tip touches a surface, a laser
   * dots the first surface its beam hits within `range`, a cutter grooves a surface its tip
   * sinks into, a nozzle lays filament `width` wide. `width` is the mark's width, m.
   */
  tool?: { kind: "pen" | "laser" | "cutter" | "nozzle"; width: number; range?: number };
  /** A belt conveyor: roller radius, m, and the belt's top surface height in the part frame. */
  belt?: { rollerRadius: number; top: number; friction: number };
  /**
   * A flywheel launcher: flywheel radius, m, its no-load speed at full duty (rad/s), the share
   * of rim speed a ball leaves with, and the ball (radius m, mass kg, drag coefficient).
   */
  launcher?: {
    flywheelRadius: number;
    noLoadSpeed: number;
    spinUpS: number;
    efficiency: number;
    ball: { radius: number; mass: number; cd: number };
  };
  /**
   * A fan-held suction skirt (X1): seal area, m²; the fan's pressure drop at full speed, Pa (its
   * static pressure); the fan's spin-up time constant, s; and the gap between seal and surface at
   * which leakage has used up all the pressure, m.
   */
  suction?: { area: number; maxPressure: number; tau: number; leakGap: number };
  /** A cable clamp (X2): friction wheel radius, m; clamp force per wheel, N; wheel friction. */
  cable?: { wheelRadius: number; clampForce: number; friction: number };
  /**
   * Skids with direction-dependent friction (X4 snake segments): Coulomb friction coefficients
   * along the part's +x and across it.
   */
  anisotropic?: { along: number; across: number };
  /** Travel of a linear axis, m. */
  travel?: number;
  /** Typical current draw while running (electronics, idle servos), A. */
  current?: number;
}

export type MechPartInput = Omit<MechPart, "geometry" | "size"> & { geometry: PrimitiveInput[] };

export function definePart(p: MechPartInput): MechPart {
  const geometry = p.geometry.map((g) => primitive.parse(g));
  const b = bounds(geometry);
  const size = b.max.map((v, i) => Math.round((v - b.min[i]!) * 1e6) / 1e6) as Vec3;
  return { ...p, size, geometry };
}

// Short constructors for the catalog.
type Opts = Partial<Pick<PrimitiveInput, "rot" | "color" | "collide" | "weight" | "displace">>;
export const box = (size: Vec3, at: Vec3 = [0, 0, 0], o: Opts = {}): PrimitiveInput => ({
  shape: "box",
  size,
  at,
  ...o,
});
export const cyl = (
  radius: number,
  height: number,
  at: Vec3 = [0, 0, 0],
  o: Opts = {},
): PrimitiveInput => ({ shape: "cylinder", radius, height, at, ...o });
export const cone = (
  radius: number,
  height: number,
  at: Vec3 = [0, 0, 0],
  o: Opts = {},
): PrimitiveInput => ({ shape: "cone", radius, height, at, ...o });
export const ball = (radius: number, at: Vec3 = [0, 0, 0], o: Opts = {}): PrimitiveInput => ({
  shape: "sphere",
  radius,
  at,
  ...o,
});
export const capsule = (
  radius: number,
  height: number,
  at: Vec3 = [0, 0, 0],
  o: Opts = {},
): PrimitiveInput => ({ shape: "capsule", radius, height, at, ...o });
export const ring = (
  radius: number,
  tube: number,
  at: Vec3 = [0, 0, 0],
  o: Omit<Opts, "collide" | "weight" | "displace"> = {},
): PrimitiveInput => ({ shape: "torus", radius, tube, at, ...o });
export const extrude = (
  points: [number, number][],
  height: number,
  at: Vec3 = [0, 0, 0],
  o: Opts = {},
): PrimitiveInput => ({ shape: "extrude", points, height, at, ...o });

/** Axle along z: a cylinder turned so it runs along z. */
export const Z_AXIS: Vec3 = [90, 0, 0];
/** Axle along x. */
export const X_AXIS: Vec3 = [0, 0, 90];

export const snap = (
  id: string,
  at: Vec3,
  normal: Vec3,
  kind: SnapPoint["kind"] = "mount",
): SnapPoint => ({ id, at, normal, kind });

/** A regular polygon of n corners on radius r in the x-z plane (first corner on +x). */
export function polygon(n: number, r: number, phaseDeg = 0): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = ((phaseDeg + (360 * i) / n) * Math.PI) / 180;
    return [r * Math.cos(a), r * Math.sin(a)] as [number, number];
  });
}

/** A rectangle with cut corners (an octagon), length lx along x and width lz along z. */
export function plate(lx: number, lz: number, cut: number): [number, number][] {
  const x = lx / 2,
    z = lz / 2;
  return [
    [x - cut, -z],
    [x, -z + cut],
    [x, z - cut],
    [x - cut, z],
    [-x + cut, z],
    [-x, z - cut],
    [-x, -z + cut],
    [-x + cut, -z],
  ];
}

export const KGF_CM = 0.0980665;
export const rpm = (r: number) => (r * 2 * Math.PI) / 60;
