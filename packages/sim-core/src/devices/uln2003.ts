import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import { drivenLevel, type PinSource } from "./sevenSegment";

/** Half steps of the 28BYJ-48 rotor per output shaft turn: 64 per rotor turn × 1:64 gearbox. */
export const BYJ48_HALF_STEPS_PER_TURN = 4096;

// Coils are written one digitalWrite at a time; the rotor follows once they are stable.
const SETTLE_CYCLES = Math.round(50e-6 * CLOCK_HZ);

/**
 * A 28BYJ-48 5 V unipolar geared stepper on a ULN2003 driver board. Each ULN2003 input
 * IN1–IN4 that is HIGH sinks one coil (blue, pink, yellow, orange) to ground, the red common
 * wire being on the board's + supply; the board's LED A–D for that input lights. The four
 * coils sit a quarter of an electrical cycle apart, so one coil on, then two adjacent, then
 * the next one alone is a half step: 4096 half steps (2048 full steps) per turn of the output
 * shaft through the 1:64 gearbox. Energizing coils in the order IN1→IN4 turns it forward
 * (positive steps, drawn clockwise). With no coil on, or two opposite ones, the rotor holds.
 * Without the + supply nothing moves and the LEDs stay dark.
 */
export class Uln2003Stepper {
  /** Signed rotor position in half steps since power-on. */
  halfSteps = 0;
  // The rotor rests where IN1+IN2 pull it (the Stepper library's step 0, as for StepperMotor),
  // so the first step from power-on counts. A real rotor snaps to the nearest pole instead.
  private phase = 1;
  private pending = false;
  private readonly settle = () => {
    this.pending = false;
    this.update();
  };

  constructor(
    private readonly runner: ModelRunner,
    private readonly inputs: PinSource[],
    private readonly powered = true,
  ) {
    const watched = new Set(inputs);
    runner.onArduinoPin((p) => {
      if (!watched.has(p) || this.pending) return;
      this.pending = true;
      runner.cpu.addClockEvent(this.settle, SETTLE_CYCLES);
    });
  }

  /** Which coils (IN1–IN4) carry current right now. */
  coils(): boolean[] {
    return this.inputs.map((p) => this.powered && drivenLevel(this.runner, p) === true);
  }

  /** Full steps of the output shaft (x.5 after a half step). */
  get steps(): number {
    return this.halfSteps / 2;
  }

  /** Output shaft angle in degrees, 0–360. */
  get angle(): number {
    const deg = (this.halfSteps * 360) / BYJ48_HALF_STEPS_PER_TURN;
    return ((deg % 360) + 360) % 360;
  }

  /** Electrical position (0–7 half steps) the energized coils pull the rotor to, if any. */
  private electrical(): number | undefined {
    let x = 0;
    let y = 0;
    this.coils().forEach((on, k) => {
      if (!on) return;
      x += Math.cos((k * Math.PI) / 2);
      y += Math.sin((k * Math.PI) / 2);
    });
    if (Math.hypot(x, y) < 0.5) return undefined; // no coil, or opposite coils cancel
    return ((Math.round(Math.atan2(y, x) / (Math.PI / 4)) % 8) + 8) % 8;
  }

  private update(): void {
    const next = this.electrical();
    if (next === undefined) return;
    const delta = (((next - this.phase) % 8) + 8) % 8;
    if (delta === 4) return; // field reversed in one go: the rotor cannot tell which way
    this.halfSteps += delta > 4 ? delta - 8 : delta;
    this.phase = next;
  }
}
