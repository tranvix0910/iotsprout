/**
 * A hobby position servo (SG90, MG996R and the like). The control signal is a pulse every
 * 20 ms; its width sets the target angle linearly between `minPulseUs` (0°) and `maxPulseUs`
 * (`range`°), as in the Arduino Servo library defaults (544–2400 µs) or a datasheet's 1–2 ms.
 * The output turns toward the target no faster than the datasheet's speed rating
 * (e.g. SG90: 0.1 s per 60° at 4.8 V) and pushes with at most its stall torque
 * (SG90: 1.8 kgf·cm).
 *
 * The world drives a revolute joint's position motor at the slewed set point, with the stall
 * torque as the motor's force limit, so a heavy load slows or stops the arm as on a real servo.
 *
 * Known limits: the internal control loop is an ideal spring-damper (no deadband, no overshoot
 * pattern of a real servo's P controller); speed and torque do not change with supply voltage;
 * pulses outside the range are clamped (a real servo may hit its end stop or ignore them); a
 * missing pulse holds the last angle, where many analog servos go limp.
 */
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

/** TowerPro SG90 with the Arduino Servo library's default pulse range. */
export const SG90: ServoParams = {
  minPulseUs: 544,
  maxPulseUs: 2400,
  range: 180,
  secondsPer60: 0.1,
  stallTorque: 1.8 * 0.0980665,
};

/** Target angle in degrees for a pulse width in µs. */
export function servoTarget(p: ServoParams, pulseUs: number): number {
  const f = (pulseUs - p.minPulseUs) / (p.maxPulseUs - p.minPulseUs);
  return Math.min(1, Math.max(0, f)) * p.range;
}

/** Maximum turning speed, degrees per second. */
export const servoSpeed = (p: ServoParams) => 60 / p.secondsPer60;

/** Moves `current` toward `target` by at most `maxRate·dt` (degrees, degrees/s, seconds). */
export function slew(current: number, target: number, maxRate: number, dt: number): number {
  const step = maxRate * dt;
  const d = target - current;
  return Math.abs(d) <= step ? target : current + Math.sign(d) * step;
}
