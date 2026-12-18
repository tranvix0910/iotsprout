import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

/**
 * Board pins wired to a hardware UART's RX, by board, with the port the runner's writeSerial
 * takes: Serial (0) on the Uno, Nano and Pro Mini, Serial1–3 on the Mega, Serial1 (port 1, the
 * USB port is 0) on the Leonardo and Micro, and the RP2040's UART0 (GPIO 1) and UART1 (GPIO 5).
 */
export const UART_RX: Record<string, Record<string, number>> = {
  uno: { D0: 0 },
  nano: { D0: 0 },
  promini: { D0: 0 },
  mega: { D0: 0, D19: 1, D17: 2, D15: 3 },
  leonardo: { D0: 1 },
  micro: { D0: 1 },
  rp2040: { D1: 0, D5: 1 },
};

/** Board pins wired to a hardware UART's TX, with their port (see UART_RX). */
export const UART_TX: Record<string, Record<string, number>> = {
  uno: { D1: 0 },
  nano: { D1: 0 },
  promini: { D1: 0 },
  mega: { D1: 0, D18: 1, D16: 2, D14: 3 },
  leonardo: { D1: 1 },
  micro: { D1: 1 },
  rp2040: { D0: 0, D4: 1 },
};

/** Serial frame: data bits, parity and stop bits (8N1 for most modules, 8E2 for SBUS). */
export interface UartFrame {
  parity?: "none" | "even";
  stopBits?: 1 | 2;
  /** Inverted line (SBUS): idle LOW, start bit HIGH. */
  inverted?: boolean;
}

/**
 * A module's UART transmit line. Wired to a board's hardware RX pin the bytes go straight into
 * that UART's receive buffer, one byte time apart; on any other pin TX is driven bit by bit, as
 * SoftwareSerial (or a pulse-reading sketch) expects. `send` queues bytes behind those already
 * going out.
 */
export class UartTx {
  private readonly port: number | undefined;
  private readonly bitCycles: number;
  private queue: number[] = [];
  private sending = false;

  constructor(
    private readonly runner: ModelRunner,
    private readonly tx: ArduinoPin | undefined,
    baud: number,
    private readonly frame: UartFrame = {},
  ) {
    this.bitCycles = CLOCK_HZ / baud;
    // An inverted line cannot drive a UART's RX without an inverter, so it is bit-banged. The
    // simulated UARTs take whole bytes, so other framings (8E2) reach them as their data bytes.
    this.port = tx && !frame.inverted ? UART_RX[runner.board.id]?.[tx] : undefined;
    if (tx && this.port === undefined) runner.setPin(tx, !frame.inverted); // idle level
  }

  /** Bytes still waiting to go out. */
  get pending(): number {
    return this.queue.length;
  }

  send(bytes: ArrayLike<number> | string): void {
    if (!this.tx) return;
    const list = typeof bytes === "string" ? [...bytes].map((c) => c.charCodeAt(0)) : bytes;
    for (let i = 0; i < list.length; i++) this.queue.push(list[i]! & 0xff);
    if (!this.sending) this.nextByte();
  }

  /** Bits per character: start, 8 data, parity, stop. */
  private get frameBits(): number {
    return 9 + (this.frame.parity === "even" ? 1 : 0) + (this.frame.stopBits ?? 1);
  }

  private nextByte(): void {
    const byte = this.queue.shift();
    if (byte === undefined) {
      this.sending = false;
      return;
    }
    this.sending = true;
    if (this.port !== undefined) {
      // One byte at a time, a little slower than the line rate, so the UART is never busy
      // when the next byte arrives (it would drop it) and sends queued from several calls
      // never interleave.
      this.runner.writeSerial([byte], this.port);
      const cycles = Math.ceil(this.bitCycles * this.frameBits * 1.02);
      this.runner.cpu.addClockEvent(() => this.nextByte(), cycles);
      return;
    }
    const tx = this.tx!;
    const data = Array.from({ length: 8 }, (_, i) => ((byte >> i) & 1) === 1);
    const bits = [false, ...data];
    if (this.frame.parity === "even") bits.push(data.filter(Boolean).length % 2 === 1);
    bits.push(...Array<boolean>(this.frame.stopBits ?? 1).fill(true));
    const levels = this.frame.inverted ? bits.map((b) => !b) : bits;
    const t0 = this.runner.cpu.cycles;
    let bit = 0;
    const step = () => {
      this.runner.setPin(tx, levels[bit]!);
      bit++;
      const next = t0 + Math.round(bit * this.bitCycles) - this.runner.cpu.cycles;
      if (bit < levels.length) this.runner.cpu.addClockEvent(step, Math.max(1, next));
      else this.runner.cpu.addClockEvent(() => this.nextByte(), Math.max(1, next));
    };
    step();
  }
}

/**
 * A module's UART receive line, wired to what the sketch transmits. On a board's hardware TX pin
 * it listens to that UART; on any other pin (SoftwareSerial) it decodes 8N1 from the pin's
 * edges, sampling each bit at its centre.
 */
export class UartRx {
  constructor(
    runner: ModelRunner,
    rx: ArduinoPin | undefined,
    baud: number,
    onByte: (byte: number) => void,
  ) {
    if (!rx) return;
    const port = UART_TX[runner.board.id]?.[rx];
    if (port !== undefined) {
      runner.onSerial((text) => {
        for (let i = 0; i < text.length; i++) onByte(text.charCodeAt(i) & 0xff);
      }, port);
      return;
    }
    const bit = CLOCK_HZ / baud;
    let busy = false;
    runner.onArduinoPin((p, high) => {
      if (p !== rx || high || busy) return;
      busy = true;
      const t0 = runner.cpu.cycles;
      let n = 0;
      let byte = 0;
      const sample = () => {
        if (n < 8 && runner.readPin(rx)) byte |= 1 << n;
        n++;
        if (n < 9) {
          runner.cpu.addClockEvent(
            sample,
            Math.max(1, Math.round(t0 + (1.5 + n) * bit) - runner.cpu.cycles),
          );
          return;
        }
        busy = false;
        if (runner.readPin(rx)) onByte(byte); // a valid stop bit
      };
      runner.cpu.addClockEvent(sample, Math.round(1.5 * bit));
    });
  }
}
