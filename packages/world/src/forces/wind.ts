import type { Rng } from "../rng";
import type { V3 } from "../math";

/**
 * Wind: a steady velocity plus seeded gusts, and the air drag it puts on a robot.
 *
 * Gusts are a first-order Gauss-Markov process per axis (the simplest form of the Dryden
 * turbulence model in MIL-F-8785C, with one time constant instead of its shaping filters):
 *
 *   g ← a · g + σ · √(1 − a²) · N(0, 1),     a = e^(−dt / T)
 *
 * so each axis has standard deviation σ (the WorldSpec's `gust`, m/s) and changes over about
 * T = 2 s. The vertical axis gets half of σ, as near the ground. Every draw comes from the
 * world's seeded generator, so a gusty run replays exactly.
 *
 * Drag on the robot: F = ½ ρ C_d A |v| v per body axis, with v the air speed relative to the
 * robot (wind minus robot velocity) in the robot frame and C_d·A from the robot's size on each
 * axis (C_d = 1.0, a bluff body; Hoerner, "Fluid-Dynamic Drag", ch. 3).
 *
 * Known limits: one gust value for the whole robot (no spatial gradient, so gusts never twist
 * it), no wind shear with height, no turbulence from obstacles or the robot's own downwash, and
 * drag acts at the centre of mass (no weathervane torque).
 */

/** Gust time constant, s. */
export const GUST_TAU = 2;
/** Bluff-body drag coefficient. */
export const BODY_CD = 1.0;

export class Gusts {
  readonly value: V3 = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly sigma: number,
    private readonly rng: Rng,
    private readonly tau = GUST_TAU,
  ) {}

  /** Advances the gusts by `dt` seconds. */
  step(dt: number): V3 {
    if (this.sigma <= 0) return this.value;
    const a = Math.exp(-dt / this.tau);
    const k = this.sigma * Math.sqrt(1 - a * a);
    this.value.x = a * this.value.x + k * this.rng.normal();
    this.value.y = a * this.value.y + 0.5 * k * this.rng.normal();
    this.value.z = a * this.value.z + k * this.rng.normal();
    return this.value;
  }
}

/** Drag force along each axis for air speed `v` (m/s, same frame as `area`), N. */
export function bodyDrag(v: V3, area: V3, rho = 1.225, cd = BODY_CD): V3 {
  const f = (s: number, a: number) => 0.5 * rho * cd * a * Math.abs(s) * s;
  return { x: f(v.x, area.x), y: f(v.y, area.y), z: f(v.z, area.z) };
}
