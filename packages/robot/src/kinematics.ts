/*
 * Arm kinematics for the lessons and samples (T15.17), from Craig, "Introduction to Robotics:
 * Mechanics and Control", ch. 3–4 (forward and inverse kinematics of planar chains) and
 * Clavel's delta robot as worked in Williams, "The Delta Parallel Robot: Kinematics Solutions".
 * Angles are radians unless the name says degrees. Every function here has a test that runs it
 * against the simulated robot (packages/world/src/arms.test.ts).
 */

/** Tip of a two-link planar arm: θ1 from +x, θ2 relative to link 1 (Craig, ch. 3). */
export function fk2(l1: number, l2: number, t1: number, t2: number): [number, number] {
  return [
    l1 * Math.cos(t1) + l2 * Math.cos(t1 + t2),
    l1 * Math.sin(t1) + l2 * Math.sin(t1 + t2),
  ];
}

/**
 * Joint angles that put a two-link planar arm's tip at (x, y), by the law of cosines:
 * cos θ2 = (x² + y² − l1² − l2²) / (2·l1·l2), θ1 = atan2(y, x) − atan2(l2·sin θ2, l1 + l2·cos θ2).
 * `elbowUp` picks the solution with θ2 < 0: reaching forward, the elbow is above the line from
 * the shoulder to the tip. Returns undefined when the point is out of reach.
 */
export function ik2(
  l1: number,
  l2: number,
  x: number,
  y: number,
  elbowUp = true,
): [number, number] | undefined {
  const c2 = (x * x + y * y - l1 * l1 - l2 * l2) / (2 * l1 * l2);
  if (c2 < -1 - 1e-9 || c2 > 1 + 1e-9) return undefined;
  const s2 = (elbowUp ? -1 : 1) * Math.sqrt(Math.max(0, 1 - c2 * c2));
  const t2 = Math.atan2(s2, c2);
  const t1 = Math.atan2(y, x) - Math.atan2(l2 * s2, l1 + l2 * c2);
  return [t1, t2];
}

const DEG = 180 / Math.PI;

/**
 * Servo angles (Servo.h degrees, 90 = rest) of the R3 arm (gripperArm) for its jaws' centre at
 * (x, y, z) in the robot frame with the gripper pointing straight down. The base turns toward
 * the point; in that vertical plane the shoulder and elbow solve a two-link IK for the wrist
 * joint, which sits `wrist + reach` above the jaws; the wrist pitch keeps the gripper vertical.
 *
 * Rest pose (all 90): upper arm up (θ1 = 90° from horizontal), forearm horizontal (θ2 = −90°
 * relative). A servo angle a turns its joint by (a − 90)° about +z, positive lifting the link,
 * so shoulder = θ1 in degrees and elbow = 90 + (θ2 + 90°) = 180 + θ2. The wrist link hangs at
 * −90° to the forearm at rest; to point straight down (−90° absolute) it must cancel the
 * forearm's pitch θ1 + θ2: wrist = 90 − (θ1 + θ2). The elbow is up, as on desktop arms.
 */
export function armServoAngles(
  arm: { shoulderY: number; upper: number; fore: number; wrist: number },
  reach: number,
  x: number,
  y: number,
  z: number,
): { base: number; shoulder: number; elbow: number; wrist: number } | undefined {
  const yaw = Math.atan2(-z, x);
  const r = Math.hypot(x, z);
  const wy = y + arm.wrist + reach - arm.shoulderY;
  const s = ik2(arm.upper, arm.fore, r, wy, true);
  if (!s) return undefined;
  const [t1, t2] = s;
  return {
    base: 90 + yaw * DEG,
    shoulder: t1 * DEG,
    elbow: 180 + t2 * DEG,
    wrist: 90 - (t1 + t2) * DEG,
  };
}

/**
 * Inverse kinematics of a 3-arm rotary delta robot (Clavel's delta): the three upper-arm
 * angles (radians, 0 = horizontal, positive down) that put the effector centre at (x, y, z).
 * Each arm i at angle φᵢ around +y swings in its own vertical plane; its elbow must lie on a
 * sphere of radius `lower` about the effector's ball joint, which gives one equation in the
 * arm angle per arm, solved in closed form (Williams, section 3).
 */
export function deltaIk(
  d: { base: number; effector: number; upper: number; lower: number; height: number },
  x: number,
  y: number,
  z: number,
): [number, number, number] | undefined {
  const out: number[] = [];
  for (const a of [0, 120, 240]) {
    const phi = (a * Math.PI) / 180;
    // The point in the arm's own frame: u outward, w along the hinge, h down from the hinges.
    const u = x * Math.cos(phi) - z * Math.sin(phi) + d.effector - d.base;
    const w = x * Math.sin(phi) + z * Math.cos(phi);
    const h = d.height - y;
    // The elbow is at (U·cos θ outward, U·sin θ down) from the hinge; the ball joint at
    // (u, h down, w). |elbow − ball|² = L² expands to A·cos θ + B·sin θ = C with
    // A = 2·U·u, B = 2·U·h, C = U² + u² + h² + w² − L².
    const U = d.upper;
    const A = 2 * U * u,
      B = 2 * U * h,
      C = U * U + u * u + h * h + w * w - d.lower * d.lower;
    const R = Math.hypot(A, B);
    if (R < 1e-12 || Math.abs(C / R) > 1) return undefined;
    // θ = atan2(B, A) ± acos(C / R); the real robot uses the branch with the elbow outward.
    const t1 = Math.atan2(B, A) - Math.acos(C / R);
    const t2 = Math.atan2(B, A) + Math.acos(C / R);
    out.push(Math.cos(t1) >= Math.cos(t2) ? t1 : t2);
  }
  return out as [number, number, number];
}
