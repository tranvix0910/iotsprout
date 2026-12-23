/** Small vector and quaternion helpers on plain {x, y, z, w} objects, as Rapier returns them. */
export interface V3 {
  x: number;
  y: number;
  z: number;
}
export interface Quat extends V3 {
  w: number;
}

/** Rotation of `deg` degrees about +y. */
export const yaw = (deg: number): Quat => {
  const h = (deg * Math.PI) / 360;
  return { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) };
};

/** Rotates v by unit quaternion q. */
export function rotate(q: Quat, v: V3): V3 {
  // t = 2 q.xyz × v; v' = v + w t + q.xyz × t
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  };
}

export const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;

/** conj(a) · b: the rotation of b seen from a's frame. */
export function relative(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z,
    x: a.w * b.x - a.x * b.w - a.y * b.z + a.z * b.y,
    y: a.w * b.y + a.x * b.z - a.y * b.w - a.z * b.x,
    z: a.w * b.z - a.x * b.y + a.y * b.x - a.z * b.w,
  };
}

/** Heading in degrees (rotation about +y) of a body whose forward is +x. */
export function headingOf(q: Quat): number {
  const f = rotate(q, { x: 1, y: 0, z: 0 });
  return (Math.atan2(-f.z, f.x) * 180) / Math.PI;
}
