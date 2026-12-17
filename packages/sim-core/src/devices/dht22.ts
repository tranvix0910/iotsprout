import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

const us = (n: number) => Math.round((n * CLOCK_HZ) / 1e6);

// AM2302/DHT22 datasheet timings, in microseconds. The DHT11 answers with the same ones.
const MIN_START_LOW = 800; // host must hold the line low for at least 800 µs (1 ms typical)
const DHT11_MIN_START_LOW = 18_000; // the DHT11 needs at least 18 ms
const RESPONSE_DELAY = 30; // sensor answers 20–40 µs after the host releases the line
const RESPONSE_LOW = 80;
const RESPONSE_HIGH = 80;
const BIT_LOW = 50;
const BIT_HIGH_0 = 26;
const BIT_HIGH_1 = 70;

/** The 40 bits a DHT22 sends: humidity ×10, temperature ×10 (bit 15 = negative), checksum. */
export function dht22Frame(temperature: number, humidity: number): number[] {
  const rh = Math.round(Math.min(100, Math.max(0, humidity)) * 10);
  const t = Math.round(Math.min(80, Math.max(-40, temperature)) * 10);
  const tRaw = t < 0 ? 0x8000 | -t : t;
  const bytes = [rh >> 8, rh & 0xff, tRaw >> 8, tRaw & 0xff];
  bytes.push(bytes.reduce((a, b) => a + b, 0) & 0xff);
  return bytes;
}

/**
 * The 40 bits a DHT11 sends: whole % RH, 0, whole °C, 0, checksum. Its resolution is 1 % RH and
 * 1 °C over its 20–90 % RH and 0–50 °C range (Aosong DHT11 datasheet), so values are rounded.
 */
export function dht11Frame(temperature: number, humidity: number): number[] {
  const rh = Math.round(Math.min(90, Math.max(20, humidity)));
  const t = Math.round(Math.min(50, Math.max(0, temperature)));
  return [rh, 0, t, 0, (rh + t) & 0xff];
}

/**
 * A DHT22 (AM2302) on one GPIO pin. When the sketch pulls the line low for at least 800 µs
 * and lets go, the sensor answers with the 80 µs low/high preamble and 40 data bits, timed in
 * CPU cycles so the DHT library decodes them as it would on real hardware.
 */
export class Dht22 {
  /** °C, −40 to 80. */
  temperature = 24;
  /** % relative humidity, 0 to 100. */
  humidity = 40;
  private lowSince: number | undefined;
  private busy = false;

  constructor(
    private readonly runner: ModelRunner,
    private readonly pin: ArduinoPin,
    private readonly frame = dht22Frame,
    private readonly minStartLow = MIN_START_LOW,
  ) {
    // A port listener, not onArduinoPin, because a DDR change alone (pinMode) also matters.
    runner.onPortWrite(() => {
      const cpu = runner.cpu;
      const hostLow = runner.isOutput(pin) && !runner.readPin(pin);
      if (hostLow) this.lowSince ??= cpu.cycles;
      else if (this.lowSince !== undefined) {
        const held = cpu.cycles - this.lowSince;
        this.lowSince = undefined;
        if (held >= us(this.minStartLow) && !this.busy) this.respond();
      }
    });
  }

  private respond(): void {
    this.busy = true;
    const steps: [boolean, number][] = [
      [false, RESPONSE_LOW],
      [true, RESPONSE_HIGH],
    ];
    for (const byte of this.frame(this.temperature, this.humidity)) {
      for (let i = 7; i >= 0; i--) {
        steps.push([false, BIT_LOW], [true, (byte >> i) & 1 ? BIT_HIGH_1 : BIT_HIGH_0]);
      }
    }
    steps.push([false, BIT_LOW]);
    const next = () => {
      const step = steps.shift();
      if (!step) {
        this.runner.releasePin(this.pin);
        this.busy = false;
        return;
      }
      this.runner.setPin(this.pin, step[0]);
      this.runner.cpu.addClockEvent(next, us(step[1]));
    };
    this.runner.cpu.addClockEvent(next, us(RESPONSE_DELAY));
  }
}

/**
 * A DHT11: the DHT22's single-wire protocol and timings, but it only answers a start pulse of at
 * least 18 ms and reports whole numbers (see dht11Frame).
 */
export class Dht11 extends Dht22 {
  constructor(runner: ModelRunner, pin: ArduinoPin) {
    super(runner, pin, dht11Frame, DHT11_MIN_START_LOW);
  }
}
