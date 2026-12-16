import type { SPIDevice } from "../avr/AvrRunner";
import type { ModelRunner } from "./runner";
import { type PinSource, drivenLevel } from "./sevenSegment";

const SECTOR = 512;

// FAT16 "superfloppy" layout (no partition table, boot sector at 0), 32 MiB in 2 KiB clusters.
const TOTAL_SECTORS = 65536;
const SECTORS_PER_CLUSTER = 4;
const RESERVED = 1;
const FAT_COPIES = 2;
const SECTORS_PER_FAT = 64; // 16343 clusters × 2 bytes, rounded up to whole sectors
const ROOT_ENTRIES = 512;
const FAT_START = RESERVED;
const ROOT_START = FAT_START + FAT_COPIES * SECTORS_PER_FAT;
const DATA_START = ROOT_START + (ROOT_ENTRIES * 32) / SECTOR;
const CLUSTERS = Math.floor((TOTAL_SECTORS - DATA_START) / SECTORS_PER_CLUSTER);
const END_OF_CHAIN = 0xfff8;
const ATTR_VOLUME = 0x08;
const ATTR_DIRECTORY = 0x10;

/** "hello.txt" → "HELLO   TXT", the 11-byte short name FAT stores. Throws if it is not 8.3. */
function shortName(name: string): string {
  const m = /^([^.]{1,8})(?:\.([^.]{1,3}))?$/.exec(name.toUpperCase());
  if (!m || /[^A-Z0-9_\-~!#$%&'()@^`{}]/.test((m[1] ?? "") + (m[2] ?? "")))
    throw new Error(`"${name}" is not an 8.3 file name`);
  return (m[1] ?? "").padEnd(8) + (m[2] ?? "").padEnd(3);
}

/**
 * A FAT16 volume held as sparse 512-byte sectors (unwritten sectors read as zeros). Only the
 * root directory and 8.3 names are supported, which is what beginner SD sketches use.
 */
export class FatImage {
  private sectors = new Map<number, Uint8Array>();

  constructor() {
    this.format();
  }

  readonly sectorCount = TOTAL_SECTORS;

  read(sector: number): Uint8Array {
    return this.sectors.get(sector) ?? new Uint8Array(SECTOR);
  }

  write(sector: number, data: Uint8Array): void {
    if (sector >= TOTAL_SECTORS) return;
    this.sectors.set(sector, Uint8Array.from(data.subarray(0, SECTOR)));
  }

  /** Erase everything and write an empty FAT16 file system. */
  format(): void {
    this.sectors.clear();
    const boot = new Uint8Array(SECTOR);
    const v = new DataView(boot.buffer);
    boot.set([0xeb, 0x3c, 0x90], 0);
    boot.set(new TextEncoder().encode("IOTSPRT "), 3);
    v.setUint16(11, SECTOR, true);
    boot[13] = SECTORS_PER_CLUSTER;
    v.setUint16(14, RESERVED, true);
    boot[16] = FAT_COPIES;
    v.setUint16(17, ROOT_ENTRIES, true);
    v.setUint16(19, 0, true); // 65536 sectors does not fit; use the 32-bit field
    boot[21] = 0xf8; // fixed disk
    v.setUint16(22, SECTORS_PER_FAT, true);
    v.setUint16(24, 63, true);
    v.setUint16(26, 255, true);
    v.setUint32(32, TOTAL_SECTORS, true);
    boot[36] = 0x80;
    boot[38] = 0x29;
    v.setUint32(39, 0x10751ee7, true);
    boot.set(new TextEncoder().encode("IOTSPROUT  FAT16   "), 43);
    boot[510] = 0x55;
    boot[511] = 0xaa;
    this.write(0, boot);
    this.setFat(0, 0xfff8);
    this.setFat(1, 0xffff);
  }

  /** Create or replace a file in the root directory. */
  writeFile(name: string, content: string | Uint8Array): void {
    const short = shortName(name);
    const data = typeof content === "string" ? new TextEncoder().encode(content) : content;
    this.deleteFile(name);
    const clusterBytes = SECTOR * SECTORS_PER_CLUSTER;
    const count = Math.ceil(data.length / clusterBytes);
    const chain: number[] = [];
    for (let c = 2; c < CLUSTERS + 2 && chain.length < count; c++)
      if (this.fat(c) === 0) chain.push(c);
    if (chain.length < count) throw new Error("SD card image is full");
    chain.forEach((c, i) => this.setFat(c, chain[i + 1] ?? 0xffff));
    chain.forEach((c, i) => {
      for (let s = 0; s < SECTORS_PER_CLUSTER; s++) {
        const start = i * clusterBytes + s * SECTOR;
        if (start >= data.length) break;
        const sector = new Uint8Array(SECTOR);
        sector.set(data.subarray(start, start + SECTOR));
        this.write(this.clusterSector(c) + s, sector);
      }
    });
    const slot = this.entries().find((e) => e.free);
    if (!slot) throw new Error("SD card root directory is full");
    const entry = new Uint8Array(32);
    const v = new DataView(entry.buffer);
    entry.set(new TextEncoder().encode(short), 0);
    entry[11] = 0x20; // archive
    const date = ((2026 - 1980) << 9) | (1 << 5) | 1;
    v.setUint16(16, date, true);
    v.setUint16(24, date, true);
    v.setUint16(26, chain[0] ?? 0, true);
    v.setUint32(28, data.length, true);
    this.writeEntry(slot.index, entry);
  }

  /** Contents of a root-directory file, or undefined if it does not exist. */
  readFile(name: string): Uint8Array | undefined {
    const short = shortName(name);
    const e = this.entries().find((x) => !x.free && x.name === short);
    if (!e) return undefined;
    const out = new Uint8Array(e.size);
    let cluster = e.cluster;
    let offset = 0;
    while (offset < e.size && cluster >= 2 && cluster < END_OF_CHAIN) {
      for (let s = 0; s < SECTORS_PER_CLUSTER && offset < e.size; s++) {
        const chunk = this.read(this.clusterSector(cluster) + s);
        out.set(chunk.subarray(0, Math.min(SECTOR, e.size - offset)), offset);
        offset += SECTOR;
      }
      cluster = this.fat(cluster);
    }
    return out;
  }

  readText(name: string): string | undefined {
    const data = this.readFile(name);
    return data && new TextDecoder().decode(data);
  }

  /** Root-directory file names, as "NAME.EXT". */
  list(): string[] {
    return (
      this.entries()
        // Long-name entries (attribute 0x0F) include the volume bit, so they are skipped too.
        .filter((e) => !e.free && !(e.attr & (ATTR_VOLUME | ATTR_DIRECTORY)))
        .map((e) => {
          const base = e.name.slice(0, 8).trimEnd();
          const ext = e.name.slice(8).trimEnd();
          return ext ? `${base}.${ext}` : base;
        })
    );
  }

  deleteFile(name: string): void {
    const short = shortName(name);
    const e = this.entries().find((x) => !x.free && x.name === short);
    if (!e) return;
    let cluster = e.cluster;
    while (cluster >= 2 && cluster < END_OF_CHAIN) {
      const next = this.fat(cluster);
      this.setFat(cluster, 0);
      cluster = next;
    }
    const entry = new Uint8Array(32);
    entry[0] = 0xe5;
    this.writeEntry(e.index, entry);
  }

  private clusterSector(cluster: number): number {
    return DATA_START + (cluster - 2) * SECTORS_PER_CLUSTER;
  }

  private fat(cluster: number): number {
    const sector = this.read(FAT_START + Math.floor((cluster * 2) / SECTOR));
    const at = (cluster * 2) % SECTOR;
    return (sector[at] ?? 0) | ((sector[at + 1] ?? 0) << 8);
  }

  private setFat(cluster: number, value: number): void {
    for (let copy = 0; copy < FAT_COPIES; copy++) {
      const n = FAT_START + copy * SECTORS_PER_FAT + Math.floor((cluster * 2) / SECTOR);
      const sector = this.read(n);
      const at = (cluster * 2) % SECTOR;
      sector[at] = value & 0xff;
      sector[at + 1] = value >> 8;
      this.write(n, sector);
    }
  }

  private entries() {
    const out: {
      index: number;
      free: boolean;
      name: string;
      attr: number;
      cluster: number;
      size: number;
    }[] = [];
    for (let i = 0; i < ROOT_ENTRIES; i++) {
      const sector = this.read(ROOT_START + Math.floor((i * 32) / SECTOR));
      const e = sector.subarray((i * 32) % SECTOR, ((i * 32) % SECTOR) + 32);
      const first = e[0] ?? 0;
      const attr = e[11] ?? 0;
      const v = new DataView(e.buffer, e.byteOffset, 32);
      out.push({
        index: i,
        free: first === 0 || first === 0xe5,
        name: new TextDecoder().decode(e.subarray(0, 11)),
        attr,
        cluster: v.getUint16(26, true),
        size: v.getUint32(28, true),
      });
      if (first === 0) break; // the rest of the directory is unused
    }
    return out;
  }

  private writeEntry(index: number, entry: Uint8Array): void {
    const n = ROOT_START + Math.floor((index * 32) / SECTOR);
    const sector = this.read(n);
    sector.set(entry, (index * 32) % SECTOR);
    this.write(n, sector);
  }
}

const R1_IDLE = 0x01;
const R1_ILLEGAL = 0x04;
const TOKEN_SINGLE = 0xfe;
const TOKEN_MULTI_WRITE = 0xfc;
const TOKEN_STOP = 0xfd;
const DATA_ACCEPTED = 0x05;

type State =
  | { kind: "idle" }
  | { kind: "reading"; sector: number } // CMD18: stream blocks until CMD12
  | { kind: "awaitToken"; multi: boolean; sector: number }
  | { kind: "receiving"; multi: boolean; sector: number; buf: number[] };

/** CRC7 of a CSD/CID register, shifted into bits 7:1 with the end bit set. */
function crc7(bytes: number[]): number {
  let crc = 0;
  for (const b of bytes) {
    for (let i = 7; i >= 0; i--) {
      const bit = ((b >> i) & 1) ^ ((crc >> 6) & 1);
      crc = ((crc << 1) & 0x7f) ^ (bit ? 0x09 : 0);
    }
  }
  return (crc << 1) | 1;
}

/**
 * A microSD card in SPI mode (SD Physical Layer Simplified Specification, chapter 7): an SDHC
 * card that answers CMD0, CMD8, CMD55/ACMD41, CMD58, CMD9/CMD10, CMD13, CMD17/CMD18/CMD12 and
 * CMD24/CMD25, on top of a FAT16 image. CRCs are not checked, as SPI mode allows (CMD59 off).
 * Sketches see a real card: SdFat formats-free mounts it, and files they write show up in
 * `image`.
 */
export class MicroSd {
  /** The card's contents. Add files before the sketch runs; read what the sketch wrote. */
  readonly image = new FatImage();
  /** The last 64 command indexes received, for debugging and tests (e.g. [0, 8, 55, 41, 58]). */
  readonly commands: number[] = [];
  private cmd: number[] = [];
  private out: number[] = [];
  private state: State = { kind: "idle" };
  private appCommand = false;
  private initialized = false;

  constructor(
    private readonly runner: ModelRunner,
    private readonly cs: PinSource | undefined,
  ) {
    if (cs && cs !== "high" && cs !== "low") {
      runner.onArduinoPin((p, high) => {
        if (p === cs && high) this.deselect();
      });
    }
  }

  /** Whether the card listens: CS LOW (or not wired, treated as tied to GND). */
  get selected(): boolean {
    return drivenLevel(this.runner, this.cs ?? "low") === false;
  }

  /** One SPI byte from the sketch; returns what the card shifts out on DO at the same time. */
  readonly transfer: SPIDevice = (byte) => {
    if (!this.selected) return 0xff;
    const reply = this.out.length ? (this.out.shift() ?? 0xff) : 0xff;
    this.accept(byte);
    return reply;
  };

  private deselect(): void {
    this.cmd = [];
    this.out = [];
    if (this.state.kind === "reading") this.state = { kind: "idle" };
  }

  private accept(byte: number): void {
    const s = this.state;
    if (s.kind === "receiving") {
      s.buf.push(byte);
      if (s.buf.length < SECTOR + 2) return; // data plus 16-bit CRC
      this.image.write(s.sector, Uint8Array.from(s.buf.slice(0, SECTOR)));
      this.out = [DATA_ACCEPTED, 0x00, 0x00]; // data response, then a short busy period
      this.state = s.multi
        ? { kind: "awaitToken", multi: true, sector: s.sector + 1 }
        : { kind: "idle" };
      return;
    }
    if (s.kind === "awaitToken" && this.cmd.length === 0) {
      if (byte === (s.multi ? TOKEN_MULTI_WRITE : TOKEN_SINGLE)) {
        this.state = { kind: "receiving", multi: s.multi, sector: s.sector, buf: [] };
        return;
      }
      if (s.multi && byte === TOKEN_STOP) {
        this.out = [0xff, 0x00, 0x00];
        this.state = { kind: "idle" };
        return;
      }
      if (byte === 0xff) return;
    }
    if (this.cmd.length === 0 && (byte & 0xc0) !== 0x40) {
      if (s.kind === "reading" && this.out.length < 4) this.queueBlock(s.sector++);
      return;
    }
    this.cmd.push(byte);
    if (this.cmd.length < 6) return;
    const [first = 0, a = 0, b = 0, c = 0, d = 0] = this.cmd;
    this.cmd = [];
    this.command(first & 0x3f, ((a << 24) | (b << 16) | (c << 8) | d) >>> 0);
  }

  private queueBlock(sector: number): void {
    this.out.push(0xff, TOKEN_SINGLE, ...this.image.read(sector), 0xff, 0xff);
  }

  private command(index: number, arg: number): void {
    const app = this.appCommand;
    this.appCommand = false;
    this.commands.push(index);
    if (this.commands.length > 64) this.commands.shift();
    const idle = this.initialized ? 0 : R1_IDLE;
    // One fill byte (0xFF) precedes every response, as SdFat and the SD library expect.
    const respond = (...bytes: number[]) => (this.out = [0xff, ...bytes]);
    if (this.state.kind === "reading" && index !== 12) this.state = { kind: "idle" };
    switch (app ? 100 + index : index) {
      case 0: // GO_IDLE_STATE
        this.initialized = false;
        this.state = { kind: "idle" };
        return void respond(R1_IDLE);
      case 8: // SEND_IF_COND: echo the check pattern, 2.7–3.6 V accepted
        return void respond(idle, 0x00, 0x00, (arg >> 8) & 0x0f, arg & 0xff);
      case 55: // APP_CMD
        this.appCommand = true;
        return void respond(idle);
      case 141: // ACMD41 SD_SEND_OP_COND
        this.initialized = true;
        return void respond(0x00);
      case 58: // READ_OCR: powered up, CCS = 1 (SDHC), 3.2–3.4 V
        return void respond(idle, 0xc0, 0xff, 0x80, 0x00);
      case 59: // CRC_ON_OFF
        return void respond(idle);
      case 9: {
        // SEND_CSD, version 2.0: capacity = (C_SIZE + 1) × 512 KiB
        const cSize = TOTAL_SECTORS / 1024 - 1;
        const csd = [0x40, 0x0e, 0x00, 0x32, 0x5b, 0x59, 0x00, (cSize >> 16) & 0x3f];
        csd.push((cSize >> 8) & 0xff, cSize & 0xff, 0x7f, 0x80, 0x0a, 0x40, 0x00);
        return void respond(0x00, 0xff, TOKEN_SINGLE, ...csd, crc7(csd), 0xff, 0xff);
      }
      case 10: {
        // SEND_CID
        const cid = [0x00, 0x49, 0x53, 0x49, 0x4f, 0x54, 0x53, 0x50, 0x10, 0, 0, 0, 1, 0x01, 0x1c];
        return void respond(0x00, 0xff, TOKEN_SINGLE, ...cid, crc7(cid), 0xff, 0xff);
      }
      case 13: // SEND_STATUS (R2)
      case 113: // ACMD13 SD_STATUS: R2, then a 64-byte status block
        if (app) return void respond(0x00, 0x00, 0xff, TOKEN_SINGLE, ...new Array(66).fill(0));
        return void respond(0x00, 0x00);
      case 16: // SET_BLOCKLEN (fixed at 512 on SDHC)
        return void respond(idle);
      case 17: // READ_SINGLE_BLOCK
        respond(0x00);
        return this.queueBlock(arg);
      case 18: // READ_MULTIPLE_BLOCK
        respond(0x00);
        this.queueBlock(arg);
        this.state = { kind: "reading", sector: arg + 1 };
        return;
      case 12: // STOP_TRANSMISSION: one stuff byte, R1, then a short busy period
        this.state = { kind: "idle" };
        return void respond(0xff, 0x00, 0x00);
      case 24: // WRITE_BLOCK
        respond(0x00);
        this.state = { kind: "awaitToken", multi: false, sector: arg };
        return;
      case 25: // WRITE_MULTIPLE_BLOCK
        respond(0x00);
        this.state = { kind: "awaitToken", multi: true, sector: arg };
        return;
      case 123: // ACMD23 SET_WR_BLK_ERASE_COUNT (a hint only)
        return void respond(0x00);
      default:
        return void respond(idle | R1_ILLEGAL);
    }
  }
}
