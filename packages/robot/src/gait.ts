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
 * A 3-joint leg as on the robot dog (L4): an abduction joint turning the whole leg about the
 * forward axis at the hip, then hip and knee as in legIk. Foot at (x forward, y up, z outward)
 * from the hip. Returns [abduction, hip, knee]: abduction positive swings the foot outward;
 * the leg's plane is then tilted, and in it the foot is `hypot(y, z)` below the hip.
 */
export function leg3Ik(
  l1: number,
  l2: number,
  x: number,
  y: number,
  z: number,
): [number, number, number] {
  const abduction = Math.atan2(z, -y) / RAD;
  const [hip, knee] = legIk(l1, l2, x, -Math.hypot(y, z));
  return [abduction, hip, knee];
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
export function gaitFoot(
  t: number,
  phase: number,
  duty: number,
  stride: number,
  lift: number,
): GaitFoot {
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

/**
 * Theo Jansen's "holy numbers" (lengths in his units; the walker uses 1 unit = 1 mm): crank m,
 * fixed pivot offset a (back) and l (down) from the crank axle, and the links b–k.
 */
export const JANSEN = {
  a: 38,
  b: 41.5,
  c: 39.3,
  d: 40.1,
  e: 55.8,
  f: 39.4,
  g: 36.7,
  h: 65.7,
  i: 49,
  j: 50,
  k: 61.9,
  l: 7.8,
  m: 15,
} as const;

export type P2 = [number, number];

/**
 * The two intersections of circles (p, r) and (q, s), or undefined when they do not meet.
 */
export function circleMeet(p: P2, r: number, q: P2, s: number): [P2, P2] | undefined {
  const dx = q[0] - p[0],
    dy = q[1] - p[1];
  const d = Math.hypot(dx, dy);
  if (d > r + s || d < Math.abs(r - s) || d === 0) return undefined;
  const a = (r * r - s * s + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r * r - a * a));
  const mx = p[0] + (a * dx) / d,
    my = p[1] + (a * dy) / d;
  return [
    [mx - (h * dy) / d, my + (h * dx) / d],
    [mx + (h * dy) / d, my - (h * dx) / d],
  ];
}

/** The point of a pair that scores higher on `by`. */
const pick = (pair: [P2, P2] | undefined, by: (p: P2) => number): P2 => {
  if (!pair) throw new Error("The Jansen linkage cannot close at this crank angle");
  return by(pair[0]) >= by(pair[1]) ? pair[0] : pair[1];
};

/**
 * Joint points of one Jansen leg for crank angle `deg` (x forward, y up, crank axle O at the
 * origin, fixed pivot B behind and below it), in Jansen units: A the crank pin; C (A–C = j,
 * B–C = b); E (B–E = d, C–E = e), so B, C, E form one rigid triangle; D (A–D = k, B–D = c);
 * F (E–F = f, D–F = g); the foot G (F–G = h, D–G = i), so D, F, G form the lower triangle.
 * Solved circle by circle (forward kinematics of a closed chain), on the branch the walker is
 * assembled in: C above, D below, E and F behind, G below. The foot traces Jansen's loop: a
 * nearly flat stroke at y ≈ −91.7 from x ≈ −55 to −18, then a lift of about 18. As the crank
 * angle increases the foot moves forward along that stroke, so a walker turns its crank the
 * other way (angle decreasing) for the feet to push it forward.
 */
export function jansenLeg(deg: number) {
  const J = JANSEN;
  const t = (deg * Math.PI) / 180;
  const O: P2 = [0, 0];
  const B: P2 = [-J.a, -J.l];
  const A: P2 = [J.m * Math.cos(t), J.m * Math.sin(t)];
  const C = pick(circleMeet(A, J.j, B, J.b), (p) => p[1]);
  const D = pick(circleMeet(A, J.k, B, J.c), (p) => -p[1]);
  const E = pick(circleMeet(B, J.d, C, J.e), (p) => -p[0]);
  const F = pick(circleMeet(E, J.f, D, J.g), (p) => -p[0]);
  const G = pick(circleMeet(F, J.h, D, J.i), (p) => -p[1]);
  return { O, A, B, C, D, E, F, G };
}

/**
 * The Otto biped's walking gait table: servo angles [left hip, right hip, left ankle, right
 * ankle] (90 = standing straight) at eight evenly spaced moments of one step cycle. The sketch
 * moves linearly from each row to the next. The ankles rock the robot from foot to foot
 * (20° each way) while the hips swing both legs together (25° each way) a quarter cycle ahead,
 * so each foot swings forward while it is unloaded. Sampled from
 * ankle = 90 + 20·sin(2πt), hip = 90 + 25·cos(2πt).
 */
export const OTTO_WALK: [number, number, number, number][] = Array.from({ length: 8 }, (_, i) => {
  const t = (2 * Math.PI * i) / 8;
  const hip = Math.round(90 + 25 * Math.cos(t));
  const ankle = Math.round(90 + 20 * Math.sin(t));
  return [hip, hip, ankle, ankle];
});

/** Linear interpolation in a gait table: row values at cycle position t (0–1, wraps). */
export function gaitTableAt(table: readonly (readonly number[])[], t: number): number[] {
  const n = table.length;
  const u = ((((t % 1) + 1) % 1) * n) % n;
  const i = Math.floor(u),
    f = u - i;
  const a = table[i]!,
    b = table[(i + 1) % n]!;
  return a.map((v, k) => v + f * (b[k]! - v));
}

/**
 * The 10-DOF biped's (L2) statically stable walk, as key poses [left foot dx, left lift,
 * right foot dx, right lift, sway roll] (metres from below the hip, degrees). Before a foot
 * lifts, all four roll joints turn by the sway, which moves the body sideways over the other
 * foot (positive sways right, onto the right foot); while both feet are down the body slides
 * forward by BIPED_GAIT.step. START runs once from standing; CYCLE repeats (two steps).
 */
export const BIPED_GAIT = { step: 0.03, lift: 0.02, sway: 17, height: 0.11, rowS: 0.4 };

function bipedRows() {
  const { step: S, lift: F, sway: R } = BIPED_GAIT;
  // Legs straight (the build pose: lift −10 mm reaches 120 mm), then a slow squat.
  const D = BIPED_GAIT.height - 2 * 0.06;
  const start = [
    [0, D, 0, D, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, -R],
    [0, 0, 0, 0, -R],
    [0, 0, 0, F, -R],
  ];
  const cycle = [
    [0, 0, S, F, -R], // right foot swung forward, raised
    [0, 0, S, 0, -R], // right foot down
    [-S, 0, 0, 0, R], // sway onto the right foot, body forward
    [-S, F, 0, 0, R], // lift the left foot
    [S, F, 0, 0, R], // swing it forward
    [S, 0, 0, 0, R], // left foot down
    [0, 0, -S, 0, -R], // sway onto the left foot, body forward
    [0, 0, -S, F, -R], // lift the right foot
  ];
  return { start, cycle };
}

/** The key pose number k of the walk: START, then CYCLE forever. */
export function bipedRow(k: number): number[] {
  const { start, cycle } = bipedRows();
  return k < start.length ? start[k]! : cycle[(k - start.length) % cycle.length]!;
}

/**
 * The 10 servo angles (degrees from 90, PCA9685 channel order of `biped10()`) at time t s of
 * the walk: key poses BIPED_GAIT.rowS apart, eased with a half cosine, then each leg solved
 * with legIk (hip to ankle 60 + 60 mm) and the ankle pitch keeping the foot flat.
 */
export function bipedPoseAt(t: number): number[] {
  const u = Math.max(0, t) / BIPED_GAIT.rowS;
  const k = Math.floor(u);
  const f = (1 - Math.cos(Math.PI * (u - k))) / 2;
  const a = bipedRow(k),
    b = bipedRow(k + 1);
  const p = a.map((v, i) => v + f * (b[i]! - v));
  return [...bipedLeg(p[0]!, p[1]!, p[4]!), ...bipedLeg(p[2]!, p[3]!, p[4]!)];
}

/** One leg's [hip roll, hip pitch, knee, ankle pitch, ankle roll] for a foot target and sway. */
export function bipedLeg(dx: number, lift: number, roll: number): number[] {
  const [hip, knee] = legIk(0.06, 0.06, dx, -BIPED_GAIT.height + lift);
  return [roll, hip, knee, -(hip + knee), -roll];
}
