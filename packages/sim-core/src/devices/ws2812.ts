import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

// WS2812B datasheet: T0H 0.4 µs, T1H 0.8 µs (±150 ns), reset is low for more than 50 µs.
const ONE_THRESHOLD = Math.round(0.6e-6 * CLOCK_HZ);
const RESET = Math.round(50e-6 * CLOCK_HZ);

/**
 * A chain of WS2812 (NeoPixel) LEDs on one data pin. Decodes bits from the high-pulse width,
 * 24 bits per LED in G, R, B order, MSB first, and latches the colours after the reset gap.
 */
export class Ws2812Strip {
  /** Colour shown by each LED, first LED at index 0. */
  readonly pixels: Rgb[];
  private incoming: number[] = [];
  private bits = 0;
  private byte = 0;
  private risenAt = 0;

  constructor(runner: ModelRunner, pin: ArduinoPin, count: number) {
    this.pixels = Array.from({ length: count }, () => ({ r: 0, g: 0, b: 0 }));
    const latch = () => this.latch();
    runner.onArduinoPin((p, high) => {
      if (p !== pin) return;
      const now = runner.cpu.cycles;
      if (high) {
        this.risenAt = now;
        return;
      }
      this.byte = (this.byte << 1) | (now - this.risenAt > ONE_THRESHOLD ? 1 : 0);
      if (++this.bits === 8) {
        // Bytes past the last LED leave the strip, so a pin that never idles cannot grow this.
        if (this.incoming.length < this.pixels.length * 3) this.incoming.push(this.byte);
        this.bits = 0;
        this.byte = 0;
      }
      if (!runner.cpu.updateClockEvent(latch, RESET)) runner.cpu.addClockEvent(latch, RESET);
    });
  }

  private latch(): void {
    const data = this.incoming;
    // Each LED keeps the first 24 bits it sees and forwards the rest down the chain.
    for (let i = 0; i < this.pixels.length && i * 3 + 2 < data.length; i++) {
      this.pixels[i] = { g: data[i * 3] ?? 0, r: data[i * 3 + 1] ?? 0, b: data[i * 3 + 2] ?? 0 };
    }
    this.incoming = [];
    this.bits = 0;
    this.byte = 0;
  }
}
