import { type AvrRunner, CLOCK_HZ } from "../avr/AvrRunner";
import type { ArduinoPin } from "../avr/pins";

/**
 * A device's UART TX line wired to a board pin: 8N1 frames (start bit LOW, 8 data bits LSB
 * first, stop bit HIGH) at `baud`, idle HIGH. Wired to D0 the bytes go straight to the
 * hardware USART (`Serial`), which does not sample the pin; any other pin is driven bit by bit,
 * so SoftwareSerial receives it. Output queued while a byte is on the wire waits its turn.
 */
export class UartTx {
  private queue: number[] = [];
  private busy = false;
  private readonly bitCycles: number;

  constructor(
    private readonly runner: AvrRunner,
    private readonly pin: ArduinoPin | undefined,
    readonly baud: number,
  ) {
    this.bitCycles = CLOCK_HZ / baud;
    if (pin && pin !== "D0") runner.setPin(pin, true);
  }

  /** Bytes still waiting to be sent. */
  get pending(): number {
    return this.queue.length;
  }

  send(text: string): void {
    if (!this.pin) return;
    if (this.pin === "D0") {
      this.runner.writeSerial(text);
      return;
    }
    this.queue.push(...new TextEncoder().encode(text));
    if (!this.busy) this.next();
  }

  private next(): void {
    const byte = this.queue.shift();
    if (byte === undefined) {
      this.busy = false;
      return;
    }
    this.busy = true;
    const pin = this.pin!;
    // Bit i of the frame: 0 = start, 1–8 = data LSB first, 9 = stop.
    const levels = [false, ...Array.from({ length: 8 }, (_, i) => ((byte >> i) & 1) === 1), true];
    const start = this.runner.cpu.cycles;
    let bit = 0;
    const step = () => {
      this.runner.setPin(pin, levels[bit]!);
      bit++;
      // Bit edges are placed from the frame start, so rounding does not accumulate.
      const due = start + Math.round(bit * this.bitCycles) - this.runner.cpu.cycles;
      if (bit < levels.length) this.runner.cpu.addClockEvent(step, Math.max(1, due));
      else this.runner.cpu.addClockEvent(() => this.next(), Math.max(1, due));
    };
    step();
  }
}
