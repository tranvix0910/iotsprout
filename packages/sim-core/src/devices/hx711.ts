import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

const us = (n: number) => Math.round((n * CLOCK_HZ) / 1e6);

// HX711 datasheet (Avia Semiconductor): with RATE low the output rate is 10 SPS and the output
// settles 400 ms after power-up or reset; PD_SCK high for more than 60 µs powers the chip down.
const SAMPLE_PERIOD = 100_000; // µs
const SETTLING = 400_000; // µs
const POWER_DOWN = 60; // µs
const FULL_SCALE = 0x7fffff;

/** Load-cell rated output in mV/V; 1.0 is typical for 5 kg and 50 kg bar and disc cells. */
const RATED_OUTPUT = 1.0;

/**
 * ADC counts per kg for a cell rated `capacity` kg. The input range is ±0.5·AVDD/gain and the
 * bridge gives RATED_OUTPUT mV per V of excitation at full load, with excitation = AVDD as on the
 * usual breakout boards, so the supply voltage cancels out.
 */
export function hx711CountsPerKg(capacity: number, gain = 128): number {
  const fullLoadFraction = RATED_OUTPUT / 1000 / (0.5 / gain);
  return (fullLoadFraction * 2 ** 23) / capacity;
}

/**
 * An HX711 24-bit load-cell ADC. DOUT (DT) goes LOW when a conversion is ready; each rising edge
 * of PD_SCK (SCK) shifts out the next bit, MSB first, two's complement. Pulse 25 pulls DOUT
 * HIGH again; 25, 26 or 27 pulses in total pick channel A gain 128, channel B gain 32 or
 * channel A gain 64 for the next conversion. Holding SCK high for over 60 µs powers it down.
 * Channel B reads `channelB` counts directly (no cell is wired to it on the module).
 */
export class Hx711 {
  /** Weight on the cell in kg. */
  load = 0;
  /** Cell capacity in kg; sets the counts per kg. */
  capacity = 50;
  /** Raw reading with no load (bridge imbalance), in gain-128 counts. */
  offset = 0;
  /** Raw counts returned for channel B. */
  channelB = 0;
  /** Gain of the conversion that will be read next: 128, 64 or 32 (channel B). */
  gain: 128 | 64 | 32 = 128;
  private ready = false;
  private word = 0;
  private pulses = 0;
  private risenAt = 0;

  constructor(
    private readonly runner: ModelRunner,
    private readonly dt: ArduinoPin,
    private readonly sck: ArduinoPin,
  ) {
    runner.setPin(dt, true);
    this.schedule(SETTLING);
    runner.onArduinoPin((p, high) => {
      if (p !== sck) return;
      const now = runner.cpu.cycles;
      if (high) {
        this.risenAt = now;
        this.clock();
        return;
      }
      if (now - this.risenAt > us(POWER_DOWN)) this.powerCycle();
    });
  }

  /** The signed 24-bit value the next conversion produces. */
  raw(gain = this.gain): number {
    const counts =
      gain === 32
        ? this.channelB
        : ((this.offset + this.load * hx711CountsPerKg(this.capacity)) * gain) / 128;
    return Math.max(-FULL_SCALE - 1, Math.min(FULL_SCALE, Math.round(counts)));
  }

  private schedule(micros: number): void {
    this.runner.cpu.clearClockEvent(this.convert);
    this.runner.cpu.addClockEvent(this.convert, us(micros));
  }

  // A new conversion every 100 ms. One that finishes mid-read waits for the read to end.
  private readonly convert = () => {
    // Not schedule(): clearing the event that is firing corrupts avr8js's event list.
    this.runner.cpu.addClockEvent(this.convert, us(SAMPLE_PERIOD));
    if (this.pulses > 0 && this.pulses < 25) return;
    this.word = this.raw() & 0xffffff;
    this.pulses = 0;
    this.ready = true;
    this.runner.setPin(this.dt, false);
  };

  private clock(): void {
    if ((!this.ready && this.pulses === 0) || this.pulses >= 27) return;
    this.ready = false;
    this.pulses++;
    if (this.pulses <= 24) {
      this.runner.setPin(this.dt, ((this.word >> (24 - this.pulses)) & 1) === 1);
      return;
    }
    this.runner.setPin(this.dt, true);
    this.gain = this.pulses === 25 ? 128 : this.pulses === 26 ? 32 : 64;
  }

  // A real power-down needs SCK held high; we notice it when SCK falls again, which also powers
  // the chip back up. It then resets to channel A, gain 128, and settles before the next sample.
  private powerCycle(): void {
    this.ready = false;
    this.pulses = 0;
    this.gain = 128;
    this.runner.setPin(this.dt, true);
    this.schedule(SETTLING);
  }
}
