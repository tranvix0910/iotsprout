import { describe, expect, it } from "vitest";
import { collectSerial, runFixture } from "../avr/fixture";
import { Max7219, Max7219Chip } from "./max7219";
import type { Mfrc522 } from "./mfrc522";
import { MifareClassic1k, crcA, parseUid } from "./mfrc522";
import type { Tm1637 } from "./tm1637";
import { attachModel } from "./models";

describe("MAX7219", () => {
  it("decodes Code B, and honours scan limit, shutdown and display test", () => {
    const chip = new Max7219Chip();
    expect(chip.shutdown).toBe(true);
    chip.write(0x0c, 1);
    chip.write(0x0b, 2);
    chip.write(0x09, 0b0000_0001);
    chip.write(0x01, 0x85); // "5." in Code B on digit 0
    chip.write(0x02, 0b0011_0000); // raw: segments B and C on digit 1
    chip.write(0x04, 0xff); // digit 3 is past the scan limit
    expect(chip.segments(0)).toBe(0x80 | 0x5b);
    expect(chip.segments(1)).toBe(0x30);
    expect(chip.segments(3)).toBe(0);
    chip.write(0x0a, 0x1f); // only the low nibble counts
    expect(chip.intensity).toBe(15);
    chip.write(0x0f, 1);
    expect(chip.segments(3)).toBe(0xff);
    expect(chip.level).toBe(16);
    chip.write(0x0f, 0);
    chip.write(0x0c, 0);
    expect(chip.segments(0)).toBe(0);
  });

  it("runs LedControl on a chain of two, the first word going to the far chip", () => {
    const runner = runFixture("max7219");
    const out = collectSerial(runner);
    const chain = attachModel(runner, "max7219", {
      pins: { DIN: "D12", CLK: "D11", CS: "D10" },
      props: { modules: 2 },
    })!.device as Max7219;
    runner.runFor(100);
    expect(out()).toBe("drawn\r\n");
    const [m0, m1] = chain.chips;
    // setLed(0, row, col): row r has bit (7 - col) set, so a diagonal from the top left.
    for (let r = 0; r < 8; r++) expect(m0!.segments(r)).toBe(0x80 >> r);
    expect(m1!.segments(0)).toBe(0xff);
    expect(m0!.intensity).toBe(8);
    // Module 0 is drawn on the right: its top-left LED is at x = 8.
    const px = chain.matrix();
    expect(px[8]).toBe(9);
    expect(px[0]).toBe(9);
    expect(px[16 + 1]).toBe(0);
    expect(px[16 + 9]).toBe(9);
    runner.runFor(300);
    expect(out()).toMatch(/module 1 off\r\n$/);
    expect(m1!.shutdown).toBe(true);
    expect(m1!.intensity).toBe(2);
    expect(chain.matrix()[0]).toBe(0);
    expect(m0!.shutdown).toBe(false);
  });

  it("takes bytes from the hardware SPI bus too, latched by CS rising", () => {
    const runner = runFixture("busy_loop");
    const chain = new Max7219(runner, { cs: "D10" }, 1);
    const { DDR, PORT } = runner.ports.B.portConfig;
    runner.cpu.writeData(DDR, 0b0000_0100); // D10 output, LOW
    chain.transfer(0x0c);
    chain.transfer(0x01);
    expect(chain.chips[0]!.shutdown).toBe(true);
    runner.cpu.writeData(PORT, 0b0000_0100);
    expect(chain.chips[0]!.shutdown).toBe(false);
  });
});

describe("TM1637", () => {
  it("decodes TM1637Display's commands: digits, colon, brightness, display off", () => {
    const runner = runFixture("tm1637");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "tm1637", {
      pins: { CLK: "D2", DIO: "D3" },
      props: {},
    })!;
    const chip = instance.device as Tm1637;
    runner.runFor(100);
    expect(out()).toBe("12:34\r\n");
    // 1, 2 (with the colon bit), 3, 4 in the library's XGFEDCBA table.
    expect([...chip.ram.subarray(0, 4)]).toEqual([0x06, 0x5b | 0x80, 0x4f, 0x66]);
    expect(chip.displayOn).toBe(true);
    expect(chip.brightness).toBe(7);
    expect(chip.duty).toBe(14 / 16);
    const view = instance.view!() as Record<string, unknown>;
    expect(view.colon).toBe(true);
    expect(view.s00).toBe(false); // "1" has no segment A
    expect(view.s01).toBe(true);
    runner.runFor(200);
    expect(out()).toMatch(/0042\r\n$/);
    expect([...chip.ram.subarray(0, 4)]).toEqual([0x3f, 0x3f, 0x66, 0x5b]);
    expect(chip.brightness).toBe(1);
    expect(chip.duty).toBe(2 / 16);
    runner.runFor(200);
    expect(out()).toMatch(/off\r\n$/);
    expect(chip.displayOn).toBe(false);
    expect(chip.segments(0)).toBe(0);
    // Every byte was acknowledged: 3 commands + 4 digits, three times.
    expect(chip.bytes).toBe(21);
  });
});

describe("MFRC522 and a MIFARE Classic 1K card", () => {
  it("computes CRC_A as ISO 14443-3 annex B", () => {
    // Annex B example: CRC_A of 0x00 0x00 is 0x1EA0 (sent A0 1E).
    expect(crcA([0x00, 0x00])).toEqual([0xa0, 0x1e]);
    expect(crcA([0x12, 0x34])).toEqual([0x26, 0xcf]);
  });

  it("parses UIDs in the usual ways", () => {
    expect(parseUid("DE AD BE EF")).toEqual([0xde, 0xad, 0xbe, 0xef]);
    expect(parseUid("01:02:03:0a")).toEqual([1, 2, 3, 10]);
    expect(parseUid("123")).toBeUndefined();
    expect(parseUid("zz zz zz zz")).toBeUndefined();
  });

  it("follows the card's state machine: REQA, anticollision, select, halt, WUPA", () => {
    const card = new MifareClassic1k([0x11, 0x22, 0x33, 0x44]);
    expect(card.receive([0x26], 7)).toEqual({ bytes: [0x04, 0x00], lastBits: 0 });
    const bcc = 0x11 ^ 0x22 ^ 0x33 ^ 0x44;
    expect(card.receive([0x93, 0x20], 0)!.bytes).toEqual([0x11, 0x22, 0x33, 0x44, bcc]);
    const sel = [0x93, 0x70, 0x11, 0x22, 0x33, 0x44, bcc];
    expect(card.receive([...sel, ...crcA(sel)], 0)!.bytes).toEqual([0x08, ...crcA([0x08])]);
    expect(card.state).toBe("active");
    const read = [0x30, 4];
    // Without authentication a READ is refused with a 4-bit NAK.
    expect(card.receive([...read, ...crcA(read)], 0)).toEqual({ bytes: [0x04], lastBits: 4 });
    const halt = [0x50, 0x00];
    expect(card.receive([0x26], 7)).toBeUndefined(); // not idle any more
    card.state = "active";
    expect(card.receive([...halt, ...crcA(halt)], 0)).toBeUndefined();
    expect(card.state).toBe("halt");
    expect(card.receive([0x26], 7)).toBeUndefined(); // REQA does not wake a halted card
    expect(card.receive([0x52], 7)!.bytes).toEqual([0x04, 0x00]); // WUPA does
  });

  it("authenticates with key A, reads and writes blocks, and hides key A", () => {
    const card = new MifareClassic1k([1, 2, 3, 4]);
    card.state = "active";
    const key = [0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
    expect(card.authenticate([0x60, 4, ...key.map(() => 0), 1, 2, 3, 4])).toBe(false);
    expect(card.state).toBe("idle");
    card.state = "active";
    expect(card.authenticate([0x60, 4, ...key, 1, 2, 3, 4])).toBe(true);
    const write = [0xa0, 5];
    expect(card.receive([...write, ...crcA(write)], 0)!.lastBits).toBe(4);
    const data = Array.from({ length: 16 }, (_, i) => i);
    expect(card.receive([...data, ...crcA(data)], 0)).toEqual({ bytes: [0x0a], lastBits: 4 });
    const read = [0x30, 5];
    expect(card.receive([...read, ...crcA(read)], 0)!.bytes.slice(0, 16)).toEqual(data);
    const trailer = [0x30, 7];
    const t = card.receive([...trailer, ...crcA(trailer)], 0)!.bytes;
    expect(t.slice(0, 6)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(t.slice(6, 10)).toEqual([0xff, 0x07, 0x80, 0x69]);
    // Block 8 is another sector.
    const other = [0x30, 8];
    expect(card.receive([...other, ...crcA(other)], 0)!.lastBits).toBe(4);
  });

  it("runs the MFRC522 library: version, UID, authenticate, write and read a block", () => {
    const runner = runFixture("mfrc522");
    const out = collectSerial(runner);
    const instance = attachModel(runner, "mfrc522", {
      pins: { SDA: "D10", RST: "D9", MOSI: "D11", MISO: "D12", SCK: "D13" },
      props: { card: false, uid: "DE AD BE EF" },
    })!;
    const reader = instance.device as Mfrc522;
    runner.runFor(400);
    expect(out()).toBe("version 92\r\n");
    instance.input!("card", true);
    runner.runFor(300);
    expect(out()).toContain("uid DE AD BE EF\r\nsak 8\r\nauth Success.\r\nwrite Success.\r\n");
    expect(out()).toContain("read Success. IoTSprout\r\n");
    // The library halts the card, so it is not seen again until it is taken away and back.
    const once = out();
    runner.runFor(200);
    expect(out()).toBe(once);
    instance.input!("uid", "01 02 03 04");
    runner.runFor(300);
    expect(out()).toContain("uid 01 02 03 04\r\n");
    expect(reader.card!.uid).toEqual([1, 2, 3, 4]);
    instance.input!("card", false);
    const after = out();
    runner.runFor(200);
    expect(out()).toBe(after);
  });
});
