import { describe, expect, it } from "vitest";
import { splitHint } from "./hint";

describe("splitHint", () => {
  it("splits off the closing hint paragraph", () => {
    expect(splitHint("Do this.\n\nThen that.\n\n**Hint:** Check the wire.")).toEqual({
      body: "Do this.\n\nThen that.",
      hint: "Check the wire.",
    });
  });

  it("keeps a multi-paragraph hint and ignores bold text mid-step", () => {
    const r = splitHint("**Why?** Because.\n\n**Hint:** One.\n\nTwo.");
    expect(r).toEqual({ body: "**Why?** Because.", hint: "One.\n\nTwo." });
  });

  it("returns no hint when there is none", () => {
    expect(splitHint("Just do it.")).toEqual({ body: "Just do it.", hint: undefined });
  });
});
