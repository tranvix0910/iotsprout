import { describe, expect, it } from "vitest";
import { initialsOf, validHandle } from "./profile";

describe("handles", () => {
  it("accepts 3 to 30 lowercase letters, digits and single dashes, starting with a letter", () => {
    for (const ok of ["ada", "ada-lovelace", "a12", "x".repeat(30)])
      expect(validHandle(ok)).toBe(true);
    for (const bad of [
      "ab",
      "1ada",
      "-ada",
      "ada-",
      "ada--l",
      "Ada",
      "ad a",
      "x".repeat(31),
      "ädä",
    ])
      expect(validHandle(bad)).toBe(false);
  });

  it("refuses words that are paths or roles", () => {
    for (const r of ["admin", "settings", "teach", "search", "api", "support"])
      expect(validHandle(r)).toBe(false);
  });
});

describe("initials", () => {
  it("takes two words, else the fallback", () => {
    expect(initialsOf("ada king lovelace", "x")).toBe("AK");
    expect(initialsOf(null, "grace")).toBe("G");
    expect(initialsOf("  ", "")).toBe("?");
  });
});
