import { describe, expect, it } from "vitest";
import { topicMatches, validFilter, validTopic } from "./topics";

describe("topics", () => {
  it.each([
    ["a/b", "a/b", true],
    ["a/+", "a/b", true],
    ["a/+", "a/b/c", false],
    ["a/#", "a/b/c", true],
    ["a/#", "a", true],
    ["#", "x/y", true],
    ["+/b", "a/b", true],
    ["a/b", "a/b/c", false],
    ["a/b/c", "a/b", false],
  ])("%s matches %s: %s", (f, t, want) => expect(topicMatches(f, t)).toBe(want));

  it("validates filters and topics", () => {
    expect(["a", "a/+", "#", "a/#"].every(validFilter)).toBe(true);
    expect(["", "a#", "#/a", "a+"].some(validFilter)).toBe(false);
    expect(validTopic("a/b")).toBe(true);
    expect(["", "a/+", "#"].some(validTopic)).toBe(false);
  });
});
