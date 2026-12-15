import { describe, expect, it } from "vitest";
import { buildBootRom } from "./bootrom";

const rom = buildBootRom(() => {});
const bytes = new Uint8Array(rom.image.buffer);
const dv = new DataView(rom.image.buffer);
const code = (a: string) => a.charCodeAt(0) | (a.charCodeAt(1) << 8);

/** Look up a code the way rom_table_lookup does, but in JS, to check the table layout. */
function lookup(tableAt: number, c: number): number {
  for (let at = tableAt; ; at += 4) {
    const k = dv.getUint16(at, true);
    if (k === 0) return 0;
    if (k === c) return dv.getUint16(at + 2, true);
  }
}

describe("boot ROM stand-in", () => {
  it("has the RP2040 header: magic, version 3 and table pointers", () => {
    expect([...bytes.slice(0x10, 0x14)]).toEqual([0x4d, 0x75, 0x01, 3]);
    expect(dv.getUint16(0x18, true) & 1).toBe(1); // Thumb lookup function
  });

  it("publishes the functions and float tables Arduino-Pico looks up", () => {
    const funcs = dv.getUint16(0x14, true);
    const data = dv.getUint16(0x16, true);
    for (const name of [
      "P3",
      "R3",
      "L3",
      "T3",
      "MS",
      "S4",
      "MC",
      "C4",
      "IF",
      "EX",
      "FC",
      "CX",
      "RE",
      "RP",
      "UB",
    ])
      expect(lookup(funcs, code(name)), name).not.toBe(0);
    for (const name of ["SF", "SD"]) {
      const table = lookup(data, code(name));
      expect(bytes[table - 2]! * 4).toBeGreaterThanOrEqual(0x80); // SF_TABLE_V2_SIZE
      expect(dv.getUint32(table, true) & 1).toBe(1); // fadd/dadd stub
    }
    expect(lookup(funcs, code("ZZ"))).toBe(0);
  });

  it("only treats its own stubs as ROM calls", () => {
    const fake = { core: { registers: new Uint32Array(16) } } as never;
    expect(rom.call(0x10000000, fake)).toBe(false);
    expect(rom.call(0x201, fake)).toBe(false);
  });
});
