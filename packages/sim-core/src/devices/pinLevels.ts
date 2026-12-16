import { PinState } from "avr8js";
import { type AvrRunner, CLOCK_HZ } from "../avr/AvrRunner";
import { type ArduinoPin, pinOf } from "../avr/pins";
import type { PinSource } from "./sevenSegment";

/**
 * The real levels of board pins as a device input sees them, including PWM driven by a timer
 * (which `readPin` does not show, as it reads the PORT register). A pin the sketch does not
 * drive as an OUTPUT reads as the input's `idle` level (its pull resistor), and "high"/"low"
 * mean tied to VCC/GND.
 */
export class PinLevels {
  private readonly levels = new Map<ArduinoPin, boolean>();

  constructor(
    private readonly runner: AvrRunner,
    pins: (PinSource | undefined)[],
    onChange?: (pin: ArduinoPin, high: boolean) => void,
  ) {
    const watched = new Set<ArduinoPin>();
    for (const p of pins) {
      if (p === undefined || p === "high" || p === "low") continue;
      watched.add(p);
      const { port, bit } = pinOf(p);
      this.levels.set(p, runner.ports[port].pinState(bit) === PinState.High);
    }
    runner.onArduinoPin((pin, high) => {
      if (!watched.has(pin) || this.levels.get(pin) === high) return;
      this.levels.set(pin, high);
      onChange?.(pin, high);
    });
  }

  /** Level of a source; `idle` when it is unwired or not driven by the sketch. */
  get(source: PinSource | undefined, idle: boolean): boolean {
    if (source === undefined) return idle;
    if (source === "high" || source === "low") return source === "high";
    return this.runner.isOutput(source) ? (this.levels.get(source) ?? idle) : idle;
  }

  /** Simulated time in seconds. */
  get seconds(): number {
    return this.runner.cpu.cycles / CLOCK_HZ;
  }
}
