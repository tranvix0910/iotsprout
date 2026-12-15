import type { AvrRunner } from "../avr/AvrRunner";
import type { ArduinoPin } from "../avr/pins";
import { Hd44780 } from "./hd44780";

/** Board pins wired to the LCD header. Give D0–D3 for 8-bit mode, omit them for 4-bit mode. */
export interface LcdParallelPins {
  rs: ArduinoPin;
  e: ArduinoPin;
  /** RW is usually tied to GND; when wired, writes are only latched while it is LOW. */
  rw?: ArduinoPin;
  d4: ArduinoPin;
  d5: ArduinoPin;
  d6: ArduinoPin;
  d7: ArduinoPin;
  d0?: ArduinoPin;
  d1?: ArduinoPin;
  d2?: ArduinoPin;
  d3?: ArduinoPin;
}

/**
 * An HD44780 character LCD on its parallel header (LiquidCrystal library), 16x2 by default.
 * The controller samples RS and D0–D7 when E falls, per the datasheet's write timing.
 * Reads (RW HIGH, busy flag) are not modelled: LiquidCrystal never reads and waits fixed times.
 */
export class LcdParallel extends Hd44780 {
  constructor(runner: AvrRunner, pins: LcdParallelPins, cols = 16, rows = 2) {
    super(cols, rows);
    const data = [pins.d0, pins.d1, pins.d2, pins.d3, pins.d4, pins.d5, pins.d6, pins.d7];
    runner.onArduinoPin((p, high) => {
      if (p !== pins.e || high) return;
      if (pins.rw && runner.readPin(pins.rw)) return;
      let bus = 0;
      data.forEach((pin, bit) => {
        if (pin && runner.readPin(pin)) bus |= 1 << bit;
      });
      this.bus(bus, runner.readPin(pins.rs));
    });
  }
}
