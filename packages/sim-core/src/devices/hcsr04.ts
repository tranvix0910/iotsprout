import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

const us = (n: number) => Math.round((n * CLOCK_HZ) / 1e6);

// µs: the datasheet asks for 10; the module also fires on ATTinyCore's delayMicroseconds(10),
// which is 9.8 µs at 16 MHz.
const MIN_TRIGGER = 8;
const BURST = 200; // eight 40 kHz cycles go out before the echo line rises
const NO_ECHO = 38_000; // µs high when nothing is in range
const SPEED_OF_SOUND = 343; // m/s in air at 20 °C

/** Echo pulse width in µs for a distance in cm (sound travels there and back). */
export function echoMicros(distanceCm: number): number {
  return (distanceCm * 2 * 1e4) / SPEED_OF_SOUND;
}

/**
 * An HC-SR04 ultrasonic sensor. A high pulse of at least 10 µs on TRIG makes ECHO go high
 * for the time sound takes to reach `distance` and come back. Out of the 2–400 cm range it
 * reports no echo with a 38 ms pulse, as the module does.
 */
export class HcSr04 {
  /** Distance to the obstacle in cm. */
  distance = 100;
  private risenAt: number | undefined;
  private busy = false;

  constructor(runner: ModelRunner, trig: ArduinoPin, echo: ArduinoPin) {
    runner.setPin(echo, false);
    runner.onArduinoPin((p, high) => {
      if (p !== trig) return;
      const now = runner.cpu.cycles;
      if (high) {
        this.risenAt = now;
        return;
      }
      if (this.risenAt === undefined || now - this.risenAt < us(MIN_TRIGGER) || this.busy) return;
      this.risenAt = undefined;
      this.busy = true;
      const width =
        this.distance >= 2 && this.distance <= 400 ? echoMicros(this.distance) : NO_ECHO;
      runner.cpu.addClockEvent(() => {
        runner.setPin(echo, true);
        runner.cpu.addClockEvent(() => {
          runner.setPin(echo, false);
          this.busy = false;
        }, us(width));
      }, us(BURST));
    });
  }
}
