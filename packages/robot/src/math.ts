/** Plain-tuple vector, quaternion and 3×3 matrix helpers. Quaternions are [x, y, z, w]. */
export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
/** Row-major 3×3 matrix. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

export const IDENTITY_Q: Quat = [0, 0, 0, 1];
export const ZERO_M: Mat3 = [0, 0, 0, 0, 0, 0, 0, 0, 0];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / (length(a) || 1));

export function qmul(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export const qconj = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

/** Rotation of `deg` degrees about a unit axis. */
export function axisAngle(axis: Vec3, deg: number): Quat {
  const h = (deg * Math.PI) / 360;
  const s = Math.sin(h);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(h)];
}

/**
 * Euler angles in degrees with three.js's default "XYZ" order (matrix Rx·Ry·Rz), so the renderer
 * can pass the same numbers to `object.rotation.set`.
 */
export function fromEuler(deg: Vec3): Quat {
  return qmul(
    qmul(axisAngle([1, 0, 0], deg[0]), axisAngle([0, 1, 0], deg[1])),
    axisAngle([0, 0, 1], deg[2]),
  );
}

/** Rotates v by unit quaternion q. */
export function rotate(q: Quat, v: Vec3): Vec3 {
  const u: Vec3 = [q[0], q[1], q[2]];
  const t = scale(cross(u, v), 2);
  return add(add(v, scale(t, q[3])), cross(u, t));
}

/** The shortest rotation taking unit vector a onto unit vector b. */
export function between(a: Vec3, b: Vec3): Quat {
  const d = dot(a, b);
  if (d < -1 + 1e-9) {
    // Opposite: turn half a revolution about any axis perpendicular to a.
    const p = Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
    return axisAngle(normalize(p), 180);
  }
  const c = cross(a, b);
  const q: Quat = [c[0], c[1], c[2], 1 + d];
  const n = Math.hypot(...q);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

export function toMat3(q: Quat): Mat3 {
  const [x, y, z, w] = q;
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y - z * w),
    2 * (x * z + y * w),
    2 * (x * y + z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z - x * w),
    2 * (x * z - y * w),
    2 * (y * z + x * w),
    1 - 2 * (x * x + y * y),
  ];
}

export function mmul(a: Mat3, b: Mat3): Mat3 {
  const r = [...ZERO_M] as Mat3;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      r[i * 3 + j] = a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!;
  return r;
}

export const transpose = (a: Mat3): Mat3 => [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];
export const madd = (a: Mat3, b: Mat3): Mat3 => a.map((v, i) => v + b[i]!) as Mat3;
export const diag = (d: Vec3): Mat3 => [d[0], 0, 0, 0, d[1], 0, 0, 0, d[2]];

/** Inertia tensor `i` (in a frame rotated by q) expressed in the outer frame: R·I·Rᵀ. */
export function rotateInertia(q: Quat, i: Mat3): Mat3 {
  const r = toMat3(q);
  return mmul(mmul(r, i), transpose(r));
}

/** Parallel-axis term for mass m at offset d: m·(|d|²·E − d·dᵀ). */
export function steiner(m: number, d: Vec3): Mat3 {
  const d2 = dot(d, d);
  return [
    m * (d2 - d[0] * d[0]),
    -m * d[0] * d[1],
    -m * d[0] * d[2],
    -m * d[1] * d[0],
    m * (d2 - d[1] * d[1]),
    -m * d[1] * d[2],
    -m * d[2] * d[0],
    -m * d[2] * d[1],
    m * (d2 - d[2] * d[2]),
  ];
}

/** Quaternion of a proper rotation matrix (Shepperd's method). */
export function fromMat3(m: Mat3): Quat {
  const [a, b, c, d, e, f, g, h, i] = m;
  const t = a + e + i;
  let q: Quat;
  if (t > 0) {
    const s = 2 * Math.sqrt(t + 1);
    q = [(h - f) / s, (c - g) / s, (d - b) / s, s / 4];
  } else if (a > e && a > i) {
    const s = 2 * Math.sqrt(1 + a - e - i);
    q = [s / 4, (b + d) / s, (c + g) / s, (h - f) / s];
  } else if (e > i) {
    const s = 2 * Math.sqrt(1 + e - a - i);
    q = [(b + d) / s, s / 4, (f + h) / s, (c - g) / s];
  } else {
    const s = 2 * Math.sqrt(1 + i - a - e);
    q = [(c + g) / s, (f + h) / s, s / 4, (d - b) / s];
  }
  const n = Math.hypot(...q);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

/**
 * Principal moments and axes of a symmetric 3×3 tensor by cyclic Jacobi rotations (Golub &
 * Van Loan, "Matrix Computations", §8.5). Returns `values` and the rotation `frame` whose
 * columns are the axes, so tensor = R(frame)·diag(values)·R(frame)ᵀ.
 */
export function principalAxes(t: Mat3): { values: Vec3; frame: Quat } {
  const a = [...t] as Mat3;
  let v = diag([1, 1, 1]);
  for (let sweep = 0; sweep < 50; sweep++) {
    const off = a[1] ** 2 + a[2] ** 2 + a[5] ** 2;
    if (off < 1e-30 * (a[0] ** 2 + a[4] ** 2 + a[8] ** 2) || off < 1e-40) break;
    for (const [p, q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ] as const) {
      const apq = a[p * 3 + q]!;
      if (Math.abs(apq) < 1e-300) continue;
      const theta = (a[q * 3 + q]! - a[p * 3 + p]!) / (2 * apq);
      const tt = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(tt * tt + 1),
        s = tt * c;
      const j = diag([1, 1, 1]);
      j[p * 3 + p] = c;
      j[q * 3 + q] = c;
      j[p * 3 + q] = s;
      j[q * 3 + p] = -s;
      const r = mmul(mmul(transpose(j), a), j);
      for (let k = 0; k < 9; k++) a[k] = r[k]!;
      v = mmul(v, j);
    }
  }
  // Keep a right-handed frame so it is a rotation.
  const det =
    v[0] * (v[4] * v[8] - v[5] * v[7]) -
    v[1] * (v[3] * v[8] - v[5] * v[6]) +
    v[2] * (v[3] * v[7] - v[4] * v[6]);
  if (det < 0) for (const k of [2, 5, 8]) v[k] = -v[k]!;
  return { values: [a[0], a[4], a[8]], frame: fromMat3(v) };
}
