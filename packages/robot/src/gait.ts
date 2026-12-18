/*
 * Leg kinematics and gaits for the legged robots (T15.16), as plain functions: the lessons'
 * reference sketches compute exactly this on the Arduino, and tests drive the sample robots
 * with it. Angles in degrees, lengths in metres.
 *
 * Planar leg frame: the hip is the origin, x forward, y up; joint angles are measured from
 * straight down, positive turning the foot forward (about +z of the robot frame).
 */

const RAD = Math.PI / 180;

/** Foot position of a 2-joint leg (femur l1, tibia l2) for hip and knee angles. */
export function legFk(l1: number, l2: number, hip: number, knee: number): [number, number] {
  const a = hip * RAD,
    b = (hip + knee) * RAD;
  return [l1 * Math.sin(a) + l2 * Math.sin(b), -l1 * Math.cos(a) - l2 * Math.cos(b)];
}

/**
 * Hip and knee angles that put a 2-joint leg's foot at (x, y), knee bent backward (knee angle
 * ≤ 0, as on most printed quadrupeds). A point out of reach is pulled in to the reach circle;
 * one closer than |l1 − l2| is pushed out to it.
 */
export function legIk(l1: number, l2: number, x: number, y: number): [number, number] {
  let d = Math.hypot(x, y);
  const max = l1 + l2 - 1e-9,
    min = Math.abs(l1 - l2) + 1e-9;
  const k = d > max ? max / d : d < min ? min / (d || 1) : 1;
  x *= k;
  y *= k;
  d *= k;
  const c = (d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2);
  const knee = -Math.acos(Math.max(-1, Math.min(1, c)));
  const hip = Math.atan2(x, -y) - Math.atan2(l2 * Math.sin(knee), l1 + l2 * Math.cos(knee));
  return [hip / RAD, knee / RAD];
}

/**
 * A 3-joint leg (coxa l0 turning about the vertical, then femur l1 and tibia l2 in the leg's
 * plane): foot at (x forward, y up, z outward) from the coxa joint. Returns [coxa, hip, knee]:
 * coxa positive turns the leg toward +x; hip and knee are planar angles measured from
 * straight out-and-down as in legIk (hip positive lifts the femur, knee bends down).
 */
export function leg3Ik(
  l0: number,
  l1: number,
  l2: number,
  x: number,
  y: number,
  z: number,
): [number, number, number] {
  const coxa = Math.atan2(x, z) / RAD;
  const r = Math.hypot(x, z) - l0;
  // In the leg plane: r outward, y up. Treat "outward" as legIk's "forward".
  const [hip, knee] = legIk(l1, l2, r, y);
  return [coxa, hip, knee];
}

export interface GaitFoot {
  /** Offset of the foot along the walking direction from its neutral point, m. */
  dx: number;
  /** Foot lift above the ground line, m. */
  lift: number;
  /** True while the foot carries weight. */
  stance: boolean;
}

/**
 * A periodic gait: every leg spends `duty` of each cycle on the ground moving back by `stride`
 * at constant speed, then swings forward with its foot raised `lift` (a half-sine). `phase`
 * gives each leg's start in the cycle (0–1).
 *
 * - crawl: one leg at a time, duty 0.75, phases LF 0, RH 0.25, RF 0.5, LH 0.75 (statically
 *   stable when the body's centre of mass stays inside the triangle of the three feet down).
 * - trot: diagonal pairs, duty 0.5, LF+RH 0, RF+LH 0.5.
 * - tripod: a hexapod's two tripods, duty 0.5.
 */
export function gaitFoot(t: number, phase: number, duty: number, stride: number, lift: number): GaitFoot {
  const u = (((t - phase) % 1) + 1) % 1;
  if (u < duty) return { dx: stride * (0.5 - u / duty), lift: 0, stance: true };
  const s = (u - duty) / (1 - duty);
  return { dx: stride * (s - 0.5), lift: lift * Math.sin(Math.PI * s), stance: false };
}

/** Leg phases (QUAD_LEGS order lf, rf, lh, rh) and duty factors of the quadruped gaits. */
export const QUAD_GAITS = {
  crawl: { phases: [0, 0.5, 0.75, 0.25], duty: 0.75 },
  trot: { phases: [0, 0.5, 0.5, 0], duty: 0.5 },
} as const;

/** Servo pulse in µs for a servo angle (Servo.h's 544–2400 µs for 0–180°). */
export const servoPulse = (deg: number) =>
  544 + (Math.min(180, Math.max(0, deg)) / 180) * (2400 - 544);
