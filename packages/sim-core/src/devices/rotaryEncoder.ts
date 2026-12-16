import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

const PHASE_MS = 1; // time between quadrature edges while turning

/**
 * A KY-040 style rotary encoder: 20 detents per turn, CLK and DT pulled HIGH at rest. Each
 * detent is one quadrature cycle; turning clockwise CLK falls before DT, counter-clockwise DT
 * falls first. The push button (SW to GND) is a plain link in the part definition.
 */
export class RotaryEncoder {
  /** Detents turned so far, clockwise positive. Updated as each step finishes. */
  position = 0;
  private pending = 0; // detents still to turn, signed
  private busy = false;

  constructor(
    private readonly runner: ModelRunner,
    private readonly clk: ArduinoPin | undefined,
    private readonly dt: ArduinoPin | undefined,
  ) {
    this.drive(true, true);
  }

  /** Board pins the encoder drives. */
  get drives(): ArduinoPin[] {
    return [this.clk, this.dt].filter((p): p is ArduinoPin => p !== undefined);
  }

  /**
   * Turn by `steps` detents (negative = counter-clockwise), one quadrature cycle each. Turns
   * requested while the knob is still moving add up, so a reversal cancels pending detents.
   */
  turn(steps: number): void {
    if (!Number.isFinite(steps)) return;
    this.pending += Math.trunc(steps);
    if (!this.busy) this.next();
  }

  private drive(clk: boolean, dt: boolean): void {
    if (this.clk) this.runner.setPin(this.clk, clk);
    if (this.dt) this.runner.setPin(this.dt, dt);
  }

  private next(): void {
    const dir = Math.sign(this.pending);
    this.pending -= dir;
    if (dir === 0) {
      this.busy = false;
      return;
    }
    this.busy = true;
    // Gray-code sequence (CLK, DT) from rest at (1, 1).
    const phases: [boolean, boolean][] =
      dir > 0
        ? [
            [false, true],
            [false, false],
            [true, false],
            [true, true],
          ]
        : [
            [true, false],
            [false, false],
            [false, true],
            [true, true],
          ];
    const cycles = Math.round((PHASE_MS / 1000) * CLOCK_HZ);
    const step = (i: number) => {
      const phase = phases[i];
      if (!phase) {
        this.position += dir;
        this.next();
        return;
      }
      this.drive(phase[0], phase[1]);
      this.runner.cpu.addClockEvent(() => step(i + 1), cycles);
    };
    step(0);
  }
}
