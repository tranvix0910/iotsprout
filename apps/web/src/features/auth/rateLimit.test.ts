import { describe, expect, it } from "vitest";
import { createRateLimiter } from "./rateLimit";

describe("createRateLimiter", () => {
  it("allows `limit` hits per window per key", () => {
    const l = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect([l.hit("a", 0), l.hit("a", 10), l.hit("a", 20)]).toEqual([true, true, false]);
    expect(l.hit("b", 20)).toBe(true);
    expect(l.blocked("a", 30)).toBe(true);
    expect(l.blocked("b", 30)).toBe(false);
    expect(l.hit("a", 1000)).toBe(true);
    expect(l.blocked("a", 1000)).toBe(false);
  });
});
