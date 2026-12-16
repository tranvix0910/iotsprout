/**
 * A small stand-in for the RP2040 boot ROM, written from the "Bootrom" chapter of the RP2040
 * datasheet. The real ROM cannot be shipped: its float library is licensed only for use on RP2040
 * silicon. Arduino-Pico firmware only needs the ROM's lookup tables and the functions they point
 * to, so each function here is a two-instruction stub (`bkpt #n; bx lr`) and the emulator runs
 * the matching JavaScript handler when it hits the breakpoint.
 */
import type { RP2040 } from "rp2040js";

/** Handler for one ROM function: reads arguments from r0–r3 and writes results back. */
type RomFn = (r: Uint32Array, chip: RP2040) => void;

const ROM_BYTES = 16 * 1024;
const LOOKUP_FN = 0x100;
const STUBS = 0x200; // stub n lives at STUBS + 4n
const FUNC_TABLE = 0x1000;
const DATA_TABLE = 0x1100;
const SF_TABLE = 0x1204; // the byte at table - 2 holds the table size in words
const SD_TABLE = 0x1304;
const TABLE_WORDS = 32; // SF_TABLE_V2_SIZE / 4
const ROM_VERSION = 3; // RP2040-B2: the SDK uses every V2/V3 table entry without shims

const code = (a: string) => a.charCodeAt(0) | (a.charCodeAt(1) << 8);

// --- bit helpers -------------------------------------------------------------------------------
const view = new DataView(new ArrayBuffer(8));
const f32 = (u: number) => (view.setUint32(0, u >>> 0, true), view.getFloat32(0, true));
const u32 = (f: number) => (view.setFloat32(0, f, true), view.getUint32(0, true));
const f64 = (lo: number, hi: number) => (
  view.setUint32(0, lo >>> 0, true),
  view.setUint32(4, hi >>> 0, true),
  view.getFloat64(0, true)
);
function setF64(r: Uint32Array, i: number, d: number): void {
  view.setFloat64(0, d, true);
  r[i] = view.getUint32(0, true);
  r[i + 1] = view.getUint32(4, true);
}
const i64 = (lo: number, hi: number) =>
  BigInt.asIntN(64, (BigInt(hi >>> 0) << 32n) | BigInt(lo >>> 0));
const u64 = (lo: number, hi: number) => (BigInt(hi >>> 0) << 32n) | BigInt(lo >>> 0);
function setI64(r: Uint32Array, v: bigint): void {
  const x = BigInt.asUintN(64, v);
  r[0] = Number(x & 0xffffffffn);
  r[1] = Number(x >> 32n);
}

// The ROM converts to integers rounding towards minus infinity and clamps out-of-range values.
const clamp = (x: number, lo: number, hi: number) =>
  Number.isNaN(x) ? 0 : Math.min(hi, Math.max(lo, x));
const toInt = (x: number) => clamp(Math.floor(x), -0x80000000, 0x7fffffff) | 0;
const toUint = (x: number) => clamp(Math.floor(x), 0, 0xffffffff) >>> 0;
function toInt64(x: number, signed: boolean): bigint {
  if (Number.isNaN(x)) return 0n;
  const lo = signed ? -(2n ** 63n) : 0n;
  const hi = signed ? 2n ** 63n - 1n : 2n ** 64n - 1n;
  if (!Number.isFinite(x)) return x > 0 ? hi : lo;
  const v = BigInt(Math.floor(x));
  return v < lo ? lo : v > hi ? hi : v;
}
const cmp = (a: number, b: number) => (a < b ? -1 : a > b ? 1 : 0);

// --- float and double tables (offsets from pico/bootrom/sf_table.h) -----------------------------
type Unary = (x: number) => number;
const F =
  (op: (a: number, b: number) => number): RomFn =>
  (r) => {
    r[0] = u32(op(f32(r[0]!), f32(r[1]!)));
  };
const F1 =
  (op: Unary): RomFn =>
  (r) => {
    r[0] = u32(op(f32(r[0]!)));
  };
const D =
  (op: (a: number, b: number) => number): RomFn =>
  (r) =>
    setF64(r, 0, op(f64(r[0]!, r[1]!), f64(r[2]!, r[3]!)));
const D1 =
  (op: Unary): RomFn =>
  (r) =>
    setF64(r, 0, op(f64(r[0]!, r[1]!)));

const floatTable: Record<number, RomFn> = {
  0x00: F((a, b) => a + b),
  0x04: F((a, b) => a - b),
  0x08: F((a, b) => a * b),
  0x0c: F((a, b) => a / b),
  0x10: (r) => (r[0] = cmp(f32(r[0]!), f32(r[1]!))),
  0x18: F1(Math.sqrt),
  0x1c: (r) => (r[0] = toInt(f32(r[0]!))),
  0x20: (r) => (r[0] = toInt(f32(r[0]!) * 2 ** (r[1]! | 0))),
  0x24: (r) => (r[0] = toUint(f32(r[0]!))),
  0x28: (r) => (r[0] = toUint(f32(r[0]!) * 2 ** (r[1]! | 0))),
  0x2c: (r) => (r[0] = u32(r[0]! | 0)),
  0x30: (r) => (r[0] = u32((r[0]! | 0) * 2 ** -(r[1]! | 0))),
  0x34: (r) => (r[0] = u32(r[0]! >>> 0)),
  0x38: (r) => (r[0] = u32((r[0]! >>> 0) * 2 ** -(r[1]! | 0))),
  0x3c: F1(Math.cos),
  // fsin also returns the cosine in r1; sincosf relies on it.
  0x40: (r) => {
    const x = f32(r[0]!);
    r[0] = u32(Math.sin(x));
    r[1] = u32(Math.cos(x));
  },
  0x44: F1(Math.tan),
  0x4c: F1(Math.exp),
  0x50: F1(Math.log),
  0x54: (r) => (r[0] = cmp(f32(r[0]!), f32(r[1]!))),
  0x58: F((y, x) => Math.atan2(y, x)),
  0x5c: (r) => (r[0] = u32(Number(i64(r[0]!, r[1]!)))),
  0x60: (r) => (r[0] = u32(Number(i64(r[0]!, r[1]!)) * 2 ** -(r[2]! | 0))),
  0x64: (r) => (r[0] = u32(Number(u64(r[0]!, r[1]!)))),
  0x68: (r) => (r[0] = u32(Number(u64(r[0]!, r[1]!)) * 2 ** -(r[2]! | 0))),
  0x6c: (r) => setI64(r, toInt64(f32(r[0]!), true)),
  0x70: (r) => setI64(r, toInt64(f32(r[0]!) * 2 ** (r[1]! | 0), true)),
  0x74: (r) => setI64(r, toInt64(f32(r[0]!), false)),
  0x78: (r) => setI64(r, toInt64(f32(r[0]!) * 2 ** (r[1]! | 0), false)),
  0x7c: (r) => setF64(r, 0, f32(r[0]!)),
};

const doubleTable: Record<number, RomFn> = {
  0x00: D((a, b) => a + b),
  0x04: D((a, b) => a - b),
  0x08: D((a, b) => a * b),
  0x0c: D((a, b) => a / b),
  0x10: (r) => (r[0] = cmp(f64(r[0]!, r[1]!), f64(r[2]!, r[3]!))),
  0x18: D1(Math.sqrt),
  0x1c: (r) => (r[0] = toInt(f64(r[0]!, r[1]!))),
  0x20: (r) => (r[0] = toInt(f64(r[0]!, r[1]!) * 2 ** (r[2]! | 0))),
  0x24: (r) => (r[0] = toUint(f64(r[0]!, r[1]!))),
  0x28: (r) => (r[0] = toUint(f64(r[0]!, r[1]!) * 2 ** (r[2]! | 0))),
  0x2c: (r) => setF64(r, 0, r[0]! | 0),
  0x30: (r) => setF64(r, 0, (r[0]! | 0) * 2 ** -(r[1]! | 0)),
  0x34: (r) => setF64(r, 0, r[0]! >>> 0),
  0x38: (r) => setF64(r, 0, (r[0]! >>> 0) * 2 ** -(r[1]! | 0)),
  0x3c: D1(Math.cos),
  0x40: D1(Math.sin),
  0x44: D1(Math.tan),
  // dsincos: sine in r0:r1, cosine in r2:r3
  0x48: (r) => {
    const x = f64(r[0]!, r[1]!);
    setF64(r, 0, Math.sin(x));
    setF64(r, 2, Math.cos(x));
  },
  0x4c: D1(Math.exp),
  0x50: D1(Math.log),
  0x54: (r) => (r[0] = cmp(f64(r[0]!, r[1]!), f64(r[2]!, r[3]!))),
  0x58: D((y, x) => Math.atan2(y, x)),
  0x5c: (r) => setF64(r, 0, Number(i64(r[0]!, r[1]!))),
  0x60: (r) => setF64(r, 0, Number(i64(r[0]!, r[1]!)) * 2 ** -(r[2]! | 0)),
  0x64: (r) => setF64(r, 0, Number(u64(r[0]!, r[1]!))),
  0x68: (r) => setF64(r, 0, Number(u64(r[0]!, r[1]!)) * 2 ** -(r[2]! | 0)),
  0x6c: (r) => setI64(r, toInt64(f64(r[0]!, r[1]!), true)),
  0x70: (r) => setI64(r, toInt64(f64(r[0]!, r[1]!) * 2 ** (r[2]! | 0), true)),
  0x74: (r) => setI64(r, toInt64(f64(r[0]!, r[1]!), false)),
  0x78: (r) => setI64(r, toInt64(f64(r[0]!, r[1]!) * 2 ** (r[2]! | 0), false)),
  0x7c: (r) => (r[0] = u32(f64(r[0]!, r[1]!))),
};

// --- general functions (codes from boot/bootrom_constants.h) ------------------------------------
const FLASH_BASE = 0x10000000;

const memset: RomFn = (r, chip) => {
  for (let i = 0; i < r[2]!; i++) chip.writeUint8(r[0]! + i, r[1]! & 0xff);
};
const memcpy: RomFn = (r, chip) => {
  for (let i = 0; i < r[2]!; i++) chip.writeUint8(r[0]! + i, chip.readUint8(r[1]! + i));
};
const nop: RomFn = () => {};

const functions: Record<string, RomFn> = {
  P3: (r) => {
    let x = r[0]!;
    let n = 0;
    for (; x; x &= x - 1) n++;
    r[0] = n;
  },
  R3: (r) => {
    let x = r[0]!;
    let y = 0;
    for (let i = 0; i < 32; i++, x >>>= 1) y = (y << 1) | (x & 1);
    r[0] = y >>> 0;
  },
  L3: (r) => (r[0] = Math.clz32(r[0]!)),
  T3: (r) => (r[0] = r[0] ? 31 - Math.clz32(r[0]! & -r[0]!) : 32),
  MS: memset,
  S4: memset,
  MC: memcpy,
  C4: memcpy,
  // Flash is plain memory in the emulator, so connecting and XIP switching do nothing.
  IF: nop,
  EX: nop,
  FC: nop,
  CX: nop,
  RE: (r, chip) => chip.flash.fill(0xff, r[0]!, r[0]! + r[1]!),
  RP: (r, chip) => {
    for (let i = 0; i < r[2]!; i++) {
      const at = r[0]! + i;
      chip.flash[at] = chip.flash[at]! & chip.readUint8(r[1]! + i); // programming only clears bits
    }
  },
};

export interface BootRom {
  image: Uint32Array;
  /** Run the ROM function whose stub holds the breakpoint at `pc`. False if it is not a stub. */
  call(pc: number, chip: RP2040): boolean;
}

/** Build the ROM image and its handlers. `onReboot` runs for reset_usb_boot (the sketch asked to stop). */
export function buildBootRom(onReboot: () => void): BootRom {
  const bytes = new Uint8Array(ROM_BYTES);
  const dv = new DataView(bytes.buffer);
  const handlers: RomFn[] = [];
  const stub = (fn: RomFn) => {
    const n = handlers.push(fn) - 1;
    const at = STUBS + n * 4;
    dv.setUint16(at, 0xbe00 | n, true); // bkpt #n
    dv.setUint16(at + 2, 0x4770, true); // bx lr
    return at | 1; // Thumb address
  };

  // Header: initial SP, reset vector, magic "Mu\x01", version, then the three table pointers.
  dv.setUint32(0, 0x20042000, true);
  dv.setUint32(4, stub(onReboot), true);
  bytes.set([0x4d, 0x75, 0x01, ROM_VERSION], 0x10);
  dv.setUint16(0x14, FUNC_TABLE, true);
  dv.setUint16(0x16, DATA_TABLE, true);
  dv.setUint16(0x18, LOOKUP_FN | 1, true);

  // rom_table_lookup(table, code): walk (code, pointer) halfword pairs until code 0.
  [
    0x8802, // 1: ldrh r2, [r0]
    0x2a00, //    cmp  r2, #0
    0xd004, //    beq  2f
    0x428a, //    cmp  r2, r1
    0xd004, //    beq  3f
    0x3004, //    adds r0, #4
    0xe7f8, //    b    1b
    0x46c0, //    nop
    0x2000, // 2: movs r0, #0
    0x4770, //    bx   lr
    0x8840, // 3: ldrh r0, [r0, #2]
    0x4770, //    bx   lr
  ].forEach((op, i) => dv.setUint16(LOOKUP_FN + i * 2, op, true));

  const entries = Object.entries({ ...functions, UB: onReboot });
  entries.forEach(([name, fn], i) => {
    dv.setUint16(FUNC_TABLE + i * 4, code(name), true);
    dv.setUint16(FUNC_TABLE + i * 4 + 2, stub(fn), true);
  });

  const table = (at: number, fns: Record<number, RomFn>) => {
    bytes[at - 2] = TABLE_WORDS;
    for (const [offset, fn] of Object.entries(fns))
      dv.setUint32(at + Number(offset), stub(fn), true);
  };
  table(SF_TABLE, floatTable);
  table(SD_TABLE, doubleTable);
  dv.setUint16(DATA_TABLE, code("SF"), true);
  dv.setUint16(DATA_TABLE + 2, SF_TABLE, true);
  dv.setUint16(DATA_TABLE + 4, code("SD"), true);
  dv.setUint16(DATA_TABLE + 6, SD_TABLE, true);

  return {
    image: new Uint32Array(bytes.buffer),
    call(pc, chip) {
      const n = (pc - STUBS) / 4;
      const fn = Number.isInteger(n) ? handlers[n] : undefined;
      if (!fn) return false;
      fn(chip.core.registers, chip);
      return true;
    },
  };
}

export { FLASH_BASE };
