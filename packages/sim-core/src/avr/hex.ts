/**
 * Parse Intel HEX (as produced by arduino-cli) into a flash image: 32 KiB for the ATmega328P by
 * default, or pass the board's flash size (256 KiB on the Mega, whose images use extended
 * address records past 64 KiB).
 */
export function loadHex(source: string, flashBytes = 0x8000): Uint16Array {
  const bytes = new Uint8Array(flashBytes);
  let base = 0;
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line[0] !== ":") throw new Error(`Invalid HEX line: ${line}`);
    const count = parseInt(line.slice(1, 3), 16);
    const addr = parseInt(line.slice(3, 7), 16);
    const type = parseInt(line.slice(7, 9), 16);
    const data = (i: number) => parseInt(line.slice(9 + i * 2, 11 + i * 2), 16);
    if (type === 1) break;
    if (type === 2) base = ((data(0) << 8) | data(1)) * 16; // extended segment address
    if (type === 4) base = ((data(0) << 8) | data(1)) * 0x10000; // extended linear address
    if (type !== 0) continue;
    if (base + addr + count > flashBytes) throw new Error("HEX data exceeds flash size");
    for (let i = 0; i < count; i++) bytes[base + addr + i] = data(i);
  }
  return new Uint16Array(bytes.buffer);
}
