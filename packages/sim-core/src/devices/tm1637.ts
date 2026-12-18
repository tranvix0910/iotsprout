import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

/** Display pulse width of each brightness setting, in 16ths (TM1637 datasheet, display control). */
export const TM1637_PULSE = [1, 2, 4, 10, 11, 12, 13, 14];

/**
 * A Titan Micro TM1637 LED driver on a 4-digit 7-segment module (the 0.36" clock board).
 * The 2-wire bus is open drain with the module's pull-ups on CLK and DIO, so a line is LOW
 * only while the sketch drives it LOW (or the chip pulls DIO for an ACK). DIO falling while
 * CLK is high is a start, rising a stop. Bits go in LSB first on CLK rising edges; after the
 * eighth bit the chip pulls DIO low from that CLK falling edge to the next one (the ACK).
 * The first byte of a transfer is a command: data (0x40, bit 2 fixed address, bit 1 read
 * keys), address (0xC0 + grid 0–5, then display bytes) or display control (0x80, bit 3 on,
 * bits 2–0 the pulse width). Grid 1's bit 7 is the module's colon.
 */
export class Tm1637 {
  /** Display RAM, one byte per grid (bit 0 = A … bit 6 = G, bit 7 = DP/colon). */
  readonly ram = new Uint8Array(6);
  displayOn = false;
  /** 0–7, see TM1637_PULSE. */
  brightness = 0;
  /** Bytes the chip acknowledged, for tests. */
  bytes = 0;
  private autoIncrement = true;
  private address = 0;
  private clk = true;
  private dio = true;
  private inTransfer = false;
  private first = true;
  private afterAddress = false;
  private bit = 0;
  private byte = 0;
  private ack = false;

  constructor(
    private readonly runner: ModelRunner,
    private readonly clkPin: ArduinoPin,
    private readonly dioPin: ArduinoPin,
  ) {
    // The module's 10 kΩ pull-ups: both lines read HIGH unless something pulls them LOW.
    runner.setPin(clkPin, true);
    runner.setPin(dioPin, true);
    runner.onPortWrite(() => this.sample());
  }

  /** Bus level of a line: LOW when the sketch drives it LOW or the chip ACKs on DIO. */
  private line(pin: ArduinoPin, chipLow = false): boolean {
    const hostLow = this.runner.isOutput(pin) && !this.runner.readPin(pin);
    return !hostLow && !chipLow;
  }

  private sample(): void {
    const clk = this.line(this.clkPin);
    const dio = this.line(this.dioPin, this.ack);
    const wasClk = this.clk;
    const wasDio = this.dio;
    this.clk = clk;
    this.dio = dio;
    if (clk && wasClk && dio !== wasDio) {
      if (!dio) this.start();
      else this.stop();
      return;
    }
    if (!this.inTransfer) return;
    if (clk && !wasClk && this.bit < 8) {
      if (dio) this.byte |= 1 << this.bit;
      this.bit++;
    } else if (!clk && wasClk && this.bit === 8) {
      if (!this.ack) {
        this.setAck(true);
        this.receive(this.byte);
      } else {
        this.setAck(false);
        this.bit = 0;
        this.byte = 0;
      }
    }
  }

  private setAck(low: boolean): void {
    this.ack = low;
    this.runner.setPin(this.dioPin, !low);
    this.dio = this.line(this.dioPin, low);
  }

  private start(): void {
    this.inTransfer = true;
    this.first = true;
    this.afterAddress = false;
    this.bit = 0;
    this.byte = 0;
  }

  private stop(): void {
    this.inTransfer = false;
    if (this.ack) this.setAck(false);
  }

  private receive(b: number): void {
    this.bytes++;
    if (!this.first) {
      // shortcut: key scan reads (data command bit 1) are not answered; the module has no keys.
      if (this.afterAddress) {
        if (this.address < 6) this.ram[this.address] = b;
        if (this.autoIncrement) this.address++;
      }
      return;
    }
    this.first = false;
    const kind = b & 0xc0;
    if (kind === 0x40) this.autoIncrement = (b & 0x04) === 0;
    else if (kind === 0xc0) {
      this.address = b & 0x07;
      this.afterAddress = true;
    } else if (kind === 0x80) {
      this.displayOn = (b & 0x08) !== 0;
      this.brightness = b & 0x07;
    }
  }

  /** Segments shown on grid `g` (0 while the display is off). */
  segments(g: number): number {
    return this.displayOn ? (this.ram[g] ?? 0) : 0;
  }

  /** Lit share of each scan, 0 (off) to 14/16. */
  get duty(): number {
    return this.displayOn ? TM1637_PULSE[this.brightness]! / 16 : 0;
  }
}
