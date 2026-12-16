import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

/** The four coil ends of a bipolar stepper. A pin left undefined reads LOW. */
export interface StepperPins {
  aPlus?: ArduinoPin;
  aMinus?: ArduinoPin;
  bPlus?: ArduinoPin;
  bMinus?: ArduinoPin;
}

// Electrical position of the rotor (in half steps, 0–7) for each coil current direction pair
// (A, B), each -1, 0 or +1. Two energized coils pull the rotor halfway between their poles.
// A sketch changes the coil pins one digitalWrite at a time (a few µs apart). The rotor cannot
// move in that time, so the coils are read once they have been stable for this long.
const SETTLE_CYCLES = Math.round(50e-6 * CLOCK_HZ);

const PHASE: Record<string, number> = {
  "1,0": 0,
  "1,1": 1,
  "0,1": 2,
  "-1,1": 3,
  "-1,0": 4,
  "-1,-1": 5,
  "0,-1": 6,
  "1,-1": 7,
};

/**
 * A bipolar stepper motor driven straight from four pins (or the outputs of an H-bridge that
 * copies them). Each coil carries current one way or the other when its two ends differ. The
 * rotor follows the field: one 1.8° full step per quarter turn of the coil sequence, 0.9° for
 * half steps, 200 full steps per revolution.
 *
 * Positive steps are the direction Arduino's Stepper library calls forward (step(+n)).
 * A jump of four half steps (field reversed in one go) is ambiguous, so the rotor stays put.
 */
export class StepperMotor {
  /** Signed position in half steps since power-on. */
  halfSteps = 0;
  // The rotor rests where both coils pull it with A+ and B+ high (the Stepper library's step
  // 0), so the first step from power-on counts. A real rotor snaps to the nearest pole instead.
  private phase = 1;
  private pending = false;
  private readonly settle = () => {
    this.pending = false;
    this.update();
  };

  constructor(
    private readonly runner: ModelRunner,
    private readonly pins: StepperPins,
    /** Full steps per revolution of the output shaft. */
    readonly stepsPerRevolution = 200,
  ) {
    const watched = new Set(Object.values(pins));
    runner.onArduinoPin((p) => {
      if (!watched.has(p) || this.pending) return;
      this.pending = true;
      runner.cpu.addClockEvent(this.settle, SETTLE_CYCLES);
    });
  }

  /** Position in full steps (x.5 after a half step). */
  get steps(): number {
    return this.halfSteps / 2;
  }

  /** Shaft angle in degrees, 0–360. */
  get angle(): number {
    const deg = (this.halfSteps * 180) / this.stepsPerRevolution;
    return ((deg % 360) + 360) % 360;
  }

  private level(pin: ArduinoPin | undefined): number {
    return pin && this.runner.readPin(pin) ? 1 : 0;
  }

  private update(): void {
    const { aPlus, aMinus, bPlus, bMinus } = this.pins;
    const a = this.level(aPlus) - this.level(aMinus);
    const b = this.level(bPlus) - this.level(bMinus);
    const next = PHASE[`${a},${b}`];
    // No current in either coil: the rotor holds where it was.
    if (next === undefined) return;
    const delta = (((next - this.phase) % 8) + 8) % 8;
    if (delta === 4) return;
    this.halfSteps += delta > 4 ? delta - 8 : delta;
    this.phase = next;
  }
}

/** Two steppers on concentric shafts. Pins ending in 1 drive the outer hand, 2 the inner one. */
export class BiaxialStepper {
  readonly outer: StepperMotor;
  readonly inner: StepperMotor;

  constructor(
    runner: ModelRunner,
    outer: StepperPins,
    inner: StepperPins,
    stepsPerRevolution = 200,
  ) {
    this.outer = new StepperMotor(runner, outer, stepsPerRevolution);
    this.inner = new StepperMotor(runner, inner, stepsPerRevolution);
  }
}
