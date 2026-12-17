/**
 * A hybrid or permanent-magnet stepper motor (NEMA 17, 28BYJ-48). Each step pulse from the
 * driver (A4988, ULN2003) moves the magnetic field by one step angle; the rotor follows like a
 * spring of stiffness about holding torque per step. While the load keeps the rotor within two
 * full steps of the field it stays in sync. Past that it falls into the next pole position, one
 * electrical cycle (four full steps) behind: the classic "missed steps"
 * (Acarnley, "Stepping Motors: a guide to theory and practice", ch. 2).
 *
 * The world drives a revolute joint's position motor at the field angle with the holding torque
 * as its force limit, and checks the sync rule after each step with `stepperSync`.
 *
 * Known limits: pull-out torque falls with step rate on a real motor (back-EMF and inductance);
 * here it is the holding torque at any speed. Resonance and microstep torque ripple are ignored.
 */
export interface StepperParams {
  /** Full steps per output revolution (200 for 1.8°; 2048 for a 28BYJ-48 in full-step mode). */
  stepsPerRev: number;
  /** Holding torque at the output, N·m. */
  holdingTorque: number;
}

/** 17HS4401-class NEMA 17: 1.8° steps, 0.4 N·m holding. */
export const NEMA17: StepperParams = { stepsPerRev: 200, holdingTorque: 0.4 };
/** 28BYJ-48 5 V geared motor in full-step mode: ~2048 steps/rev, ~34 mN·m (0.34 kgf·cm). */
export const BYJ48: StepperParams = { stepsPerRev: 2048, holdingTorque: 0.034 };

/** Step angle in radians. */
export const stepAngle = (p: StepperParams) => (2 * Math.PI) / p.stepsPerRev;

/**
 * Field angle (radians) for a signed step count, shifted by `slip` steps lost so far. If the
 * rotor at `rotor` radians is more than two full steps from it, the rotor has fallen into the
 * neighbouring electrical cycle: returns the new slip (±4 steps per cycle lost).
 */
export function stepperSync(p: StepperParams, steps: number, slip: number, rotor: number): number {
  const a = stepAngle(p);
  const err = rotor - (steps + slip) * a;
  if (Math.abs(err) <= 2 * a) return slip;
  return slip + 4 * Math.round(err / (4 * a));
}
