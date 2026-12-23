/** FNV-1a over the bit patterns of float values, folded into a running 32-bit hash. */
export function fnv1a(hash: number, words: Uint32Array): number {
  let h = hash >>> 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    for (let b = 0; b < 32; b += 8) {
      h ^= (w >>> b) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h;
}

export const FNV_OFFSET = 0x811c9dc5;
