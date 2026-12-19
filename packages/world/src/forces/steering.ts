/**
 * Ackermann steering geometry and the kinematic bicycle model (Rajamani, "Vehicle Dynamics and
 * Control", 2nd ed., sections 2.2 and 3.2).
 *
 * A car turns without scrubbing its tyres when every wheel rolls around one turning centre on
 * the line through the rear axle. The bicycle model lumps the two front wheels into one centre
 * wheel steered by δ; with wheelbase L the turning radius of the rear axle centre is
 *
 *   R = L / tan δ
 *
 * A front wheel at lateral offset z (positive to the right) is R + z from the centre, so it
 * must turn to
 *
 *   δ_wheel = atan(L / (R + z)) = atan(L·tan δ / (L + z·tan δ))
 *
 * The inner wheel turns more than the outer one. Real cars get close to this with a trapezoid
 * of tie rods; the simulator gives each knuckle its exact angle.
 *
 * Known limits: the linkage is ideal (no tie-rod error, no compliance or backlash); the servo
 * drives each knuckle with its full stall torque, as if each had its own servo; kingpin
 * inclination, caster and the tyre's self-aligning torque are not modelled.
 */

const RAD = Math.PI / 180;

/**
 * The knuckle angle in degrees for a bicycle steering angle `deltaDeg` (positive turns left),
 * a wheelbase `wheelbase` m and the knuckle's lateral offset `z` m (right positive). δ is
 * clamped to ±`maxDeg`.
 */
export function ackermannAngle(deltaDeg: number, wheelbase: number, z: number, maxDeg = 30) {
  const d = Math.max(-maxDeg, Math.min(maxDeg, deltaDeg)) * RAD;
  const t = Math.tan(d);
  return Math.atan2(wheelbase * t, wheelbase + z * t) / RAD;
}

/** Turning radius of the rear axle centre for a bicycle steering angle, m (Infinity when straight). */
export function turningRadius(deltaDeg: number, wheelbase: number): number {
  const t = Math.tan(deltaDeg * RAD);
  return t === 0 ? Infinity : wheelbase / t;
}

/** The bicycle steering angle in degrees that drives a circle of radius `radius` m. */
export function steeringForRadius(radius: number, wheelbase: number): number {
  return Math.atan(wheelbase / radius) / RAD;
}

/** One step of the kinematic bicycle model about the rear axle centre: x, z, heading (rad). */
export function bicycleStep(
  s: { x: number; z: number; heading: number },
  speed: number,
  deltaDeg: number,
  wheelbase: number,
  dt: number,
) {
  // Heading is counter-clockwise from above; +x forward at heading 0, so a left turn moves −z.
  const heading = s.heading + ((speed * Math.tan(deltaDeg * RAD)) / wheelbase) * dt;
  return {
    x: s.x + speed * Math.cos(s.heading) * dt,
    z: s.z - speed * Math.sin(s.heading) * dt,
    heading,
  };
}
