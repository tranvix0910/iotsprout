import { type AvrRunner, CLOCK_HZ } from "../avr/AvrRunner";
import { type ArduinoPin, pinOf } from "../avr/pins";

const us = (n: number) => Math.round((n * CLOCK_HZ) / 1e6);

// AM2302/DHT22 datasheet timings, in microseconds.
const MIN_START_LOW = 800; // host must hold the line low for at least 800 µs (1 ms typical)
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
    private readonly runner: AvrRunner,
    private readonly pin: ArduinoPin,
  ) {
    const { port, bit } = pinOf(pin);
    const gpio = runner.ports[port];
    // A port listener, not onArduinoPin, because a DDR change alone (pinMode) also matters.
    gpio.addListener(() => {
      const mask = 1 << bit;
      const cpu = runner.cpu;
      const hostLow =
        ((cpu.data[gpio.portConfig.DDR] ?? 0) & mask) !== 0 &&
        ((cpu.data[gpio.portConfig.PORT] ?? 0) & mask) === 0;
      if (hostLow) this.lowSince ??= cpu.cycles;
      else if (this.lowSince !== undefined) {
        const held = cpu.cycles - this.lowSince;
        this.lowSince = undefined;
        if (held >= us(MIN_START_LOW) && !this.busy) this.respond();
      }
    });
  }

  private respond(): void {
    this.busy = true;
    const steps: [boolean, number][] = [
      [false, RESPONSE_LOW],
      [true, RESPONSE_HIGH],
    ];
    for (const byte of dht22Frame(this.temperature, this.humidity)) {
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
