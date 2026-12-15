/** Parse Intel HEX (as produced by arduino-cli) into a 32 KiB ATmega328P flash image. */
export function loadHex(source: string, flashBytes = 0x8000): Uint16Array {
  const bytes = new Uint8Array(flashBytes);
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line[0] !== ":") throw new Error(`Invalid HEX line: ${line}`);
    const count = parseInt(line.slice(1, 3), 16);
    const addr = parseInt(line.slice(3, 7), 16);
    const type = parseInt(line.slice(7, 9), 16);
    if (type === 1) break;
    if (type !== 0) continue;
    if (addr + count > flashBytes) throw new Error("HEX data exceeds flash size");
    for (let i = 0; i < count; i++) {
      bytes[addr + i] = parseInt(line.slice(9 + i * 2, 11 + i * 2), 16);
    }
  }
  return new Uint16Array(bytes.buffer);
}
