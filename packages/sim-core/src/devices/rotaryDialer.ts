import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

const ms = (n: number) => Math.round((n * CLOCK_HZ) / 1000);

// Loop-disconnect dialling: 10 pulses per second with a break of about 60 ms and a make of
// about 40 ms (ITU-T Q.23 annex / Bell System 61/39 break ratio). Digit n sends n pulses,
// except 0 which sends 10.
export const DIAL_BREAK_MS = 60;
export const DIAL_MAKE_MS = 40;
// Time for the finger to wind the dial up before it returns and pulses, and the gap after the
// last pulse until the off-normal contact opens again.
const WIND_UP_MS = 200;
const SETTLE_MS = 50;

/**
 * An old-style rotary phone dial with two contacts to GND.
 *
 * DIAL is the off-normal contact: it closes (LOW) as soon as the dial leaves its rest position
 * and opens again when the dial is back. PULSE is the pulse contact: closed (LOW) at rest, it
 * opens once per pulse while the dial returns. Open contacts are released, so the sketch reads
 * them HIGH through INPUT_PULLUP, as on real hardware.
 */
export class RotaryDialer {
  /** Digit being dialled, or undefined at rest. */
  dialing: number | undefined;

  constructor(
    private readonly runner: ModelRunner,
    private readonly dialPin: ArduinoPin | undefined,
    private readonly pulsePin: ArduinoPin | undefined,
  ) {
    this.contact(dialPin, false);
    this.contact(pulsePin, true);
  }

  /** Dial one digit (0–9). Ignored while the dial is still turning. */
  dial(digit: number): boolean {
    if (this.dialing !== undefined || !Number.isInteger(digit) || digit < 0 || digit > 9)
      return false;
    this.dialing = digit;
    const { cpu } = this.runner;
    this.contact(this.dialPin, true);
    let pulses = digit === 0 ? 10 : digit;
    const breakContact = () => {
      this.contact(this.pulsePin, false);
      cpu.addClockEvent(make, ms(DIAL_BREAK_MS));
    };
    const make = () => {
      this.contact(this.pulsePin, true);
      if (--pulses > 0) cpu.addClockEvent(breakContact, ms(DIAL_MAKE_MS));
      else cpu.addClockEvent(rest, ms(SETTLE_MS));
    };
    const rest = () => {
      this.contact(this.dialPin, false);
      this.dialing = undefined;
    };
    cpu.addClockEvent(breakContact, ms(WIND_UP_MS));
    return true;
  }

  private contact(pin: ArduinoPin | undefined, closed: boolean): void {
    if (!pin) return;
    if (closed) this.runner.setPin(pin, false);
    else this.runner.releasePin(pin);
  }
}
