import { CLOCK_HZ, type SPIDevice } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import type { ArduinoPin } from "../avr/pins";

// Register addresses (NXP MFRC522 datasheet, section 9.2).
const COMMAND = 0x01;
const COM_IRQ = 0x04;
const DIV_IRQ = 0x05;
const ERROR = 0x06;
const STATUS2 = 0x08;
const FIFO_DATA = 0x09;
const FIFO_LEVEL = 0x0a;
const CONTROL = 0x0c;
const BIT_FRAMING = 0x0d;
const MODE = 0x11;
const TX_CONTROL = 0x14;
const CRC_RESULT_H = 0x21;
const CRC_RESULT_L = 0x22;
const T_MODE = 0x2a;
const T_PRESCALER = 0x2b;
const T_RELOAD_H = 0x2c;
const T_RELOAD_L = 0x2d;
const VERSION = 0x37;

// Commands (section 10.3).
const IDLE = 0x0;
const CALC_CRC = 0x3;
const TRANSCEIVE = 0xc;
const MF_AUTHENT = 0xe;
const SOFT_RESET = 0xf;

// ComIrqReg bits.
const TX_IRQ = 0x40;
const RX_IRQ = 0x20;
const IDLE_IRQ = 0x10;
const TIMER_IRQ = 0x01;
const CRC_IRQ = 0x04;
const MF_CRYPTO1_ON = 0x08;

/** Reset values that differ from 0x00 (section 9.3). */
const RESET: Record<number, number> = {
  [COMMAND]: 0x20,
  0x02: 0x80,
  [DIV_IRQ]: 0x00,
  [COM_IRQ]: 0x14,
  [STATUS2]: 0x00,
  [CONTROL]: 0x10,
  0x0e: 0x80,
  [MODE]: 0x3f,
  0x17: 0x84,
  0x18: 0x84,
  0x19: 0x4d,
  0x1a: 0x10,
  [CRC_RESULT_H]: 0xff,
  [CRC_RESULT_L]: 0xff,
  0x24: 0x26,
  0x26: 0x48,
  0x27: 0x88,
  0x28: 0x26,
  0x29: 0x87,
  // Chip version 2.0 (section 9.3.4.8).
  [VERSION]: 0x92,
};

/** CRC_A of ISO/IEC 14443-3 (preset 0x6363, reflected polynomial 0x8408), low byte first. */
export function crcA(data: ArrayLike<number>, preset = 0x6363): [number, number] {
  let crc = preset;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i]! & 0xff;
    for (let b = 0; b < 8; b++) crc = crc & 1 ? (crc >> 1) ^ 0x8408 : crc >> 1;
  }
  return [crc & 0xff, crc >> 8];
}

/** "DE AD BE EF" or "deadbeef" → 4 bytes, or undefined if it is not 4 hex bytes. */
export function parseUid(text: string): number[] | undefined {
  const hex = text.replace(/[\s:-]/g, "");
  if (!/^[0-9a-fA-F]{8}$/.test(hex)) return undefined;
  return Array.from({ length: 4 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

const FACTORY_KEY = [0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
/** Transport configuration access bits (MF1S50 datasheet, section 8.7). */
const TRANSPORT_ACCESS = [0xff, 0x07, 0x80, 0x69];

/**
 * A MIFARE Classic 1K card (NXP MF1S50) with a 4-byte UID: 16 sectors of 4 blocks, the last
 * block of each holding key A, the access bits and key B, as shipped (keys FF…FF).
 */
export class MifareClassic1k {
  readonly blocks: Uint8Array[];
  state: "idle" | "ready" | "active" | "halt" = "idle";
  /** Sector authenticated with Crypto1, or -1. */
  authenticated = -1;
  /** Block a WRITE command is waiting to receive, or -1. */
  private pendingWrite = -1;

  constructor(readonly uid: number[]) {
    this.blocks = Array.from({ length: 64 }, () => new Uint8Array(16));
    const bcc = uid.reduce((a, b) => a ^ b, 0);
    // Block 0: UID, BCC, SAK, ATQA, then manufacturer data.
    this.blocks[0]!.set([...uid, bcc, 0x08, 0x04, 0x00]);
    for (let s = 0; s < 16; s++)
      this.blocks[s * 4 + 3]!.set([...FACTORY_KEY, ...TRANSPORT_ACCESS, ...FACTORY_KEY]);
  }

  private frame(bytes: number[]): number[] {
    return [...bytes, ...crcA(bytes)];
  }

  /** A frame from the reader; the answer as bytes and valid bits of the last byte, or none. */
  receive(data: number[], txLastBits: number): { bytes: number[]; lastBits: number } | undefined {
    const cmd = data[0];
    // REQA / WUPA are 7-bit short frames.
    if (txLastBits === 7 && data.length === 1) {
      // WUPA also wakes a halted card; any other state goes back to IDLE (ISO 14443-3 fig. 7).
      const wakes = this.state === "idle" || (cmd === 0x52 && this.state === "halt");
      if ((cmd === 0x26 || cmd === 0x52) && wakes) {
        this.state = "ready";
        this.authenticated = -1;
        return { bytes: [0x04, 0x00], lastBits: 0 };
      }
      if (cmd === 0x26 || cmd === 0x52) this.state = this.state === "halt" ? "halt" : "idle";
      return undefined;
    }
    if (this.state === "ready" && cmd === 0x93) {
      const bcc = this.uid.reduce((a, b) => a ^ b, 0);
      if (data[1] === 0x20) return { bytes: [...this.uid, bcc], lastBits: 0 };
      if (data[1] === 0x70 && data.length === 9 && this.checkCrc(data)) {
        if (this.uid.every((b, i) => data[2 + i] === b) && data[6] === bcc) {
          this.state = "active";
          return { bytes: this.frame([0x08]), lastBits: 0 };
        }
      }
      return undefined;
    }
    if (this.state !== "active") {
      this.state = this.state === "halt" ? "halt" : "idle";
      return undefined;
    }
    if (this.pendingWrite >= 0) {
      const block = this.pendingWrite;
      this.pendingWrite = -1;
      if (data.length !== 18 || !this.checkCrc(data)) return this.nak();
      this.blocks[block]!.set(data.slice(0, 16));
      return this.ack();
    }
    if (!this.checkCrc(data)) {
      this.state = "idle";
      return undefined;
    }
    if (cmd === 0x50 && data[1] === 0x00) {
      this.state = "halt";
      this.authenticated = -1;
      return undefined;
    }
    const block = data[1] ?? 0;
    const inSector = block < 64 && block >> 2 === this.authenticated;
    if (cmd === 0x30) {
      if (!inSector) return this.nak();
      const bytes = Array.from(this.blocks[block]!);
      // Key A never reads back; key B does in the transport configuration (MF1S50 table 7).
      if ((block & 3) === 3) bytes.fill(0, 0, 6);
      return { bytes: this.frame(bytes), lastBits: 0 };
    }
    if (cmd === 0xa0) {
      // shortcut: access bits are not decoded; every block but the manufacturer block 0 is
      // writable after authentication, as in the transport configuration.
      if (!inSector || block === 0) return this.nak();
      this.pendingWrite = block;
      return this.ack();
    }
    return this.nak();
  }

  /** MFAuthent: command, block, 6 key bytes, 4 UID bytes. Whether the key is right. */
  authenticate(data: number[]): boolean {
    if (this.state !== "active" || data.length < 12) return false;
    const block = data[1]!;
    if (block >= 64) return false;
    const trailer = this.blocks[(block & ~3) + 3]!;
    const key = data[0] === 0x61 ? trailer.subarray(10, 16) : trailer.subarray(0, 6);
    const ok =
      key.every((b, i) => data[2 + i] === b) && this.uid.every((b, i) => data[8 + i] === b);
    if (ok) this.authenticated = block >> 2;
    else this.state = "idle";
    return ok;
  }

  private checkCrc(data: number[]): boolean {
    if (data.length < 3) return false;
    const [lo, hi] = crcA(data.slice(0, -2));
    return data.at(-2) === lo && data.at(-1) === hi;
  }

  private ack() {
    return { bytes: [0x0a], lastBits: 4 };
  }

  private nak() {
    return { bytes: [0x04], lastBits: 4 };
  }
}

/**
 * An NXP MFRC522 13.56 MHz reader on its SPI interface (the blue RC522 module), with one card
 * that can be put on the antenna or taken away. Modelled from the datasheet: the register
 * file with its reset values, the 64-byte FIFO, ComIrq/DivIrq set/clear writes, the timer that
 * ends a Transceive nobody answers (TAuto, prescaler and reload), and the Idle, CalcCRC
 * (CRC_A with ModeReg's preset), Transceive, MFAuthent and SoftReset commands. The card speaks
 * ISO 14443-3A and MIFARE Classic frames in the clear: Crypto1 is not computed, the
 * MFCrypto1On bit only marks a successful authentication.
 */
export class Mfrc522 {
  readonly regs = new Uint8Array(64);
  private fifo: number[] = [];
  /** The card on the antenna, or undefined. */
  card: MifareClassic1k | undefined;
  private address: number | undefined;
  private reading = false;
  private poweredDown = false;

  constructor(
    private readonly runner: ModelRunner,
    private readonly cs: ArduinoPin,
    rst?: ArduinoPin,
  ) {
    this.reset();
    runner.onArduinoPin((p, high) => {
      if (p === cs) this.address = undefined;
      if (p === rst) {
        if (!high && runner.isOutput(rst)) this.poweredDown = true;
        else if (high && this.poweredDown) {
          // NRSTPD rising edge: a hard reset (section 8.8.1).
          this.poweredDown = false;
          this.reset();
        }
      }
    });
  }

  private reset(): void {
    this.cancelTimer();
    this.regs.fill(0);
    for (const [a, v] of Object.entries(RESET)) this.regs[Number(a)] = v;
    this.fifo = [];
  }

  private set(reg: number, bits: number): void {
    this.regs[reg] = this.regs[reg]! | bits;
  }

  private clear(reg: number, bits: number): void {
    this.regs[reg] = this.regs[reg]! & ~bits;
  }

  private get selected(): boolean {
    return this.runner.isOutput(this.cs) && !this.runner.readPin(this.cs);
  }

  /**
   * One SPI byte (section 8.1.2): the first byte after NSS falls is the address, bit 7 set
   * for a read; a read answers each following byte with the register and takes it as the
   * next address, a write stores each following byte at the address (FIFO bursts).
   */
  readonly transfer: SPIDevice = (byte) => {
    if (!this.selected || this.poweredDown) return 0xff;
    if (this.address === undefined) {
      this.address = (byte >> 1) & 0x3f;
      this.reading = (byte & 0x80) !== 0;
      return 0x00;
    }
    if (this.reading) {
      const value = this.read(this.address);
      this.address = (byte >> 1) & 0x3f;
      return value;
    }
    this.write(this.address, byte);
    return 0x00;
  };

  read(reg: number): number {
    if (reg === FIFO_DATA) return this.fifo.shift() ?? 0;
    if (reg === FIFO_LEVEL) return this.fifo.length;
    return this.regs[reg] ?? 0;
  }

  write(reg: number, value: number): void {
    switch (reg) {
      case COMMAND:
        this.regs[COMMAND] = value & 0x3f;
        this.command(value & 0x0f);
        return;
      case COM_IRQ:
      case DIV_IRQ: {
        // Bit 7 (Set1/Set2) says whether the marked bits are set or cleared.
        const mask = value & 0x7f;
        this.regs[reg] = value & 0x80 ? this.regs[reg]! | mask : this.regs[reg]! & ~mask;
        return;
      }
      case FIFO_DATA:
        if (this.fifo.length < 64) this.fifo.push(value);
        else this.set(ERROR, 0x10); // BufferOvfl
        return;
      case FIFO_LEVEL:
        if (value & 0x80) {
          this.fifo = [];
          this.clear(ERROR, 0x10);
        }
        return;
      case STATUS2:
        // Software may only clear MFCrypto1On; bits 7 and 6 are plain settings.
        this.regs[STATUS2] = (this.regs[STATUS2]! & MF_CRYPTO1_ON & value) | (value & 0xc0);
        if (!(value & MF_CRYPTO1_ON) && this.card) this.card.authenticated = -1;
        return;
      case BIT_FRAMING:
        this.regs[BIT_FRAMING] = value;
        if (value & 0x80 && (this.regs[COMMAND]! & 0x0f) === TRANSCEIVE) this.transceive();
        return;
      case ERROR:
      case VERSION:
      case 0x07: // Status1Reg
        return;
      default:
        this.regs[reg] = value;
    }
  }

  private command(cmd: number): void {
    if (cmd === SOFT_RESET) {
      this.reset();
      return;
    }
    if (cmd === IDLE) {
      this.cancelTimer();
      return;
    }
    this.regs[ERROR] = 0;
    if (cmd === CALC_CRC) {
      const presets = [0x0000, 0x6363, 0xa671, 0xffff];
      const [lo, hi] = crcA(this.fifo, presets[this.regs[MODE]! & 0x03]);
      this.fifo = [];
      this.regs[CRC_RESULT_L] = lo;
      this.regs[CRC_RESULT_H] = hi;
      this.set(DIV_IRQ, CRC_IRQ);
    } else if (cmd === MF_AUTHENT) {
      const data = this.fifo;
      this.fifo = [];
      if (this.inField && this.card!.authenticate(data)) {
        this.set(STATUS2, MF_CRYPTO1_ON);
        this.regs[COMMAND] = IDLE;
        this.set(COM_IRQ, IDLE_IRQ | TX_IRQ);
      } else this.startTimer();
    }
  }

  /** Whether the antenna drivers are on (TxControlReg Tx1RFEn and Tx2RFEn) and a card is there. */
  private get inField(): boolean {
    return (this.regs[TX_CONTROL]! & 0x03) !== 0 && this.card !== undefined;
  }

  private transceive(): void {
    const data = this.fifo;
    this.fifo = [];
    this.clear(BIT_FRAMING, 0x80);
    this.set(COM_IRQ, TX_IRQ);
    const answer = this.inField
      ? this.card!.receive(data, this.regs[BIT_FRAMING]! & 0x07)
      : undefined;
    if (!answer) {
      this.startTimer();
      return;
    }
    this.cancelTimer();
    this.fifo = answer.bytes.slice(0, 64);
    this.regs[CONTROL] = (this.regs[CONTROL]! & ~0x07) | answer.lastBits;
    this.set(COM_IRQ, RX_IRQ | IDLE_IRQ);
  }

  // The timer starts when transmission ends (TAuto) and sets TimerIRq when it reaches zero.
  private readonly timeout = () => {
    this.set(COM_IRQ, TIMER_IRQ);
  };

  private startTimer(): void {
    this.cancelTimer();
    if (!(this.regs[T_MODE]! & 0x80)) return;
    const prescaler = ((this.regs[T_MODE]! & 0x0f) << 8) | this.regs[T_PRESCALER]!;
    const reload = (this.regs[T_RELOAD_H]! << 8) | this.regs[T_RELOAD_L]!;
    // Section 9.3.3.10: t = (2·TPreScaler + 1)·(TReload + 1) / 13.56 MHz.
    const seconds = ((2 * prescaler + 1) * (reload + 1)) / 13.56e6;
    this.runner.cpu.addClockEvent(this.timeout, Math.max(1, Math.round(seconds * CLOCK_HZ)));
  }

  private cancelTimer(): void {
    this.runner.cpu.clearClockEvent(this.timeout);
  }
}
