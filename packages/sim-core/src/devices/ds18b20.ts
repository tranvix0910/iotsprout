import { CLOCK_HZ } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

const us = (n: number) => Math.round((n * CLOCK_HZ) / 1e6);

// DS18B20 datasheet (Maxim 19-7487), 1-Wire timing in microseconds.
const RESET_LOW = 470; // tRSTL is 480 µs minimum; a little slack for the host's rounding
const WRITE_ONE_MAX = 15; // the slave samples 15 µs after the falling edge: shorter low = 1
const PRESENCE_WAIT = 30; // tPDHIGH 15–60 µs after the host releases the line
const PRESENCE_LOW = 120; // tPDLOW 60–240 µs
const READ_ZERO_HOLD = 30; // a 0 is held low past the host's sample point (tRDV 15 µs)

/** Max conversion time by resolution (datasheet tCONV): 93.75, 187.5, 375 and 750 ms. */
export const DS18B20_CONVERSION_MS: Record<number, number> = {
  9: 93.75,
  10: 187.5,
  11: 375,
  12: 750,
};

/** Dallas/Maxim CRC8 (x^8 + x^5 + x^4 + 1, LSB first), used for the ROM code and scratchpad. */
export function crc8(bytes: readonly number[]): number {
  let crc = 0;
  for (const byte of bytes) {
    let b = byte;
    for (let i = 0; i < 8; i++) {
      const mix = (crc ^ b) & 1;
      crc >>= 1;
      if (mix) crc ^= 0x8c;
      b >>= 1;
    }
  }
  return crc;
}

/**
 * The temperature register for `celsius` at a resolution of 9–12 bits: 1/16 °C per count in
 * two's complement, with the bits below the resolution left 0 (datasheet Figure 4). Clamped to
 * the sensor's −55 to +125 °C range.
 */
export function ds18b20Raw(celsius: number, resolution: number): number {
  const step = 1 << (12 - resolution); // counts of 1/16 °C per LSB at this resolution
  const t = Math.min(125, Math.max(-55, celsius));
  return (Math.round((t * 16) / step) * step) & 0xffff;
}

type Op = "receive" | { send: number };
const RECEIVE = "receive";
const SEND_1: Op = { send: 1 };
type Session = Generator<Op, unknown, number>;

/** DS18B20s on each 1-Wire line: a slave pulling low pulls the whole line low. */
const lines = new WeakMap<ModelRunner, Map<string, Set<Ds18b20>>>();

/**
 * A DS18B20 1-Wire digital thermometer on a module with its 4.7 kΩ pull-up, so the line idles
 * HIGH. It answers a reset with a presence pulse, then runs the ROM commands (READ, MATCH, SKIP,
 * SEARCH and ALARM SEARCH ROM) and the function commands (CONVERT T, WRITE/READ/COPY
 * SCRATCHPAD, RECALL E², READ POWER SUPPLY) as the datasheet describes, bit by bit in the host's
 * time slots. Several on one pin share the line like wired-AND, so a search finds each of them.
 */
export class Ds18b20 {
  /** °C the next CONVERT T measures, −55 to 125. */
  temperature = 22;
  /** The 64-bit ROM code: family 0x28, a 48-bit serial number, CRC8. */
  readonly rom: number[];
  /** Scratchpad bytes 0–7 (byte 8 is its CRC); the temperature reads 85 °C at power-up. */
  private readonly pad: number[];
  /** TH, TL and configuration held in EEPROM (COPY SCRATCHPAD and RECALL E²). */
  private eeprom: [number, number, number];
  private converting = false;
  private pulling = false;
  private lowSince: number | undefined;
  private slot: Op | undefined;
  private session: Session | undefined;
  private op: Op | undefined;
  private readonly peers: Set<Ds18b20>;

  constructor(
    private readonly runner: ModelRunner,
    private readonly pin: ArduinoPin,
    /** Distinguishes sensors on one line; by default the next number on this pin. */
    serial?: number,
  ) {
    let byRunner = lines.get(runner);
    if (!byRunner) lines.set(runner, (byRunner = new Map()));
    let peers = byRunner.get(pin);
    if (!peers) byRunner.set(pin, (peers = new Set()));
    this.peers = peers;
    const n = serial ?? peers.size + 1;
    peers.add(this);
    const id = [0x28, n & 0xff, (n >> 8) & 0xff, 0x4b, 0x46, 0x31, 0x00];
    this.rom = [...id, crc8(id)];
    // Factory EEPROM: 12-bit resolution (config 0x7F). The datasheet leaves TH/TL to the user;
    // 75/70 °C is what shipped units commonly hold.
    this.eeprom = [75, 70, 0x7f];
    // Bytes 5–7 are reserved: FFh, (varies; 0Ch on the parts we model), 10h.
    this.pad = [0x50, 0x05, ...this.eeprom, 0xff, 0x0c, 0x10];
    this.drive(false);

    runner.onPortWrite(() => {
      const hostLow = runner.isOutput(pin) && !runner.readPin(pin);
      if (hostLow && this.lowSince === undefined) this.fall();
      else if (!hostLow && this.lowSince !== undefined) this.rise();
    });
  }

  /** Resolution in bits (9–12), from configuration bits R1 R0. */
  get resolution(): number {
    return 9 + ((this.pad[4]! >> 5) & 3);
  }

  /** Set by each conversion: its whole degrees at or above TH, or at or below TL (signed). */
  private alarmFlag = false;
  get alarm(): boolean {
    return this.alarmFlag;
  }

  /** The 9 bytes READ SCRATCHPAD sends: the 8 data bytes and their CRC8. */
  get scratchpad(): number[] {
    return [...this.pad, crc8(this.pad)];
  }

  /** Pull the line low (true) or let the pull-up hold it high. */
  private drive(low: boolean): void {
    this.pulling = low;
    const any = [...this.peers].some((d) => d.pulling);
    this.runner.setPin(this.pin, !any);
  }

  private fall(): void {
    this.lowSince = this.runner.cpu.cycles;
    const op = (this.slot = this.op);
    if (op === undefined || op === RECEIVE) return;
    // A read slot: a 0 holds the line low past the host's sample point, a 1 leaves it alone.
    if (op.send === 0) {
      this.drive(true);
      this.runner.cpu.addClockEvent(() => this.drive(false), us(READ_ZERO_HOLD));
    }
    this.advance(0);
  }

  private rise(): void {
    const held = this.runner.cpu.cycles - this.lowSince!;
    this.lowSince = undefined;
    if (held >= us(RESET_LOW)) return this.reset();
    if (this.slot === RECEIVE) this.advance(held < us(WRITE_ONE_MAX) ? 1 : 0);
  }

  private advance(bit: number): void {
    const next = this.session?.next(bit);
    this.op = next && !next.done ? next.value : undefined;
    if (next?.done) this.session = undefined;
  }

  /** A reset pulse: answer with presence and wait for a ROM command. */
  private reset(): void {
    this.session = this.transaction();
    this.op = this.session.next().value as Op;
    this.runner.cpu.addClockEvent(() => {
      this.drive(true);
      this.runner.cpu.addClockEvent(() => this.drive(false), us(PRESENCE_LOW));
    }, us(PRESENCE_WAIT));
  }

  private *transaction(): Session {
    const command = yield* this.receiveByte();
    switch (command) {
      case 0x33: // READ ROM
        for (const b of this.rom) yield* this.sendByte(b);
        break;
      case 0x55: // MATCH ROM: drop out at the first bit that differs
        for (let i = 0; i < 64; i++)
          if ((yield RECEIVE) !== ((this.rom[i >> 3]! >> (i & 7)) & 1)) return;
        break;
      case 0xcc: // SKIP ROM
        break;
      case 0xf0: // SEARCH ROM
        return yield* this.search();
      case 0xec: // ALARM SEARCH: only a device whose last conversion set the alarm flag answers
        if (this.alarmFlag) yield* this.search();
        return;
      default:
        return;
    }
    yield* this.function();
  }

  /** SEARCH ROM: each ROM bit, its complement, then the host's choice; the host resets after. */
  private *search(): Session {
    for (let i = 0; i < 64; i++) {
      const bit = (this.rom[i >> 3]! >> (i & 7)) & 1;
      yield { send: bit };
      yield { send: bit ^ 1 };
      if ((yield RECEIVE) !== bit) return;
    }
  }

  private *function(): Session {
    const command = yield* this.receiveByte();
    switch (command) {
      case 0x44: // CONVERT T: read slots return 0 until the conversion is done
        this.convert();
        for (;;) yield { send: this.converting ? 0 : 1 };
      case 0x4e: // WRITE SCRATCHPAD: TH, TL, configuration (only R1 R0 are writable)
        this.pad[2] = yield* this.receiveByte();
        this.pad[3] = yield* this.receiveByte();
        this.pad[4] = 0x1f | ((yield* this.receiveByte()) & 0x60);
        return;
      case 0xbe: // READ SCRATCHPAD: the host may stop with a reset at any time
        for (const b of this.scratchpad) yield* this.sendByte(b);
        for (;;) yield SEND_1;
      case 0x48: // COPY SCRATCHPAD to EEPROM
        this.eeprom = [this.pad[2]!, this.pad[3]!, this.pad[4]!];
        for (;;) yield SEND_1;
      case 0xb8: // RECALL E²
        [this.pad[2], this.pad[3], this.pad[4]] = this.eeprom;
        for (;;) yield SEND_1;
      case 0xb4: // READ POWER SUPPLY: 1 = powered from VDD, not parasite power
        for (;;) yield SEND_1;
      default:
        return;
    }
  }

  private convert(): void {
    if (this.converting) return;
    this.converting = true;
    const ms = DS18B20_CONVERSION_MS[this.resolution]!;
    this.runner.cpu.addClockEvent(
      () => {
        const raw = ds18b20Raw(this.temperature, this.resolution);
        this.pad[0] = raw & 0xff;
        this.pad[1] = raw >> 8;
        const whole = ((raw << 16) >> 16) >> 4;
        const signed = (b: number) => (b << 24) >> 24;
        this.alarmFlag = whole >= signed(this.pad[2]!) || whole <= signed(this.pad[3]!);
        this.converting = false;
      },
      Math.round((ms * CLOCK_HZ) / 1000),
    );
  }

  private *receiveByte(): Generator<Op, number, number> {
    let v = 0;
    for (let i = 0; i < 8; i++) v |= (yield RECEIVE) << i;
    return v;
  }

  private *sendByte(b: number): Generator<Op, void, number> {
    for (let i = 0; i < 8; i++) yield { send: (b >> i) & 1 };
  }
}
