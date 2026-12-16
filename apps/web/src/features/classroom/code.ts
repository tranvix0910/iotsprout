import { randomInt } from "node:crypto";

/** No 0/O, 1/I/L: codes are read aloud and copied from a board. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 8;
/** How long a join code works; the teacher can make a new one at any time. */
export const CODE_DAYS = 30;

export function newJoinCode(): string {
  let s = "";
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

/** What learners type: spaces, dashes and lowercase are fine. */
export const normalizeCode = (raw: string) => raw.toUpperCase().replace(/[\s-]+/g, "");

export const codeExpiry = (now = new Date()) => new Date(now.getTime() + CODE_DAYS * 86_400_000);
