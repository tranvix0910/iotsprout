import { describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { createRateLimiter } from "../auth/rateLimit";
import { limitedSearch, searchRequest } from "./handlers";

/** A database stand-in that counts project queries and finds nothing. */
function countingDb() {
  const state = { queries: 0 };
  const chain: Record<string, unknown> = {};
  for (const m of ["from", "innerJoin", "where", "orderBy", "limit"]) chain[m] = () => chain;
  chain.then = (ok: (rows: unknown[]) => unknown) => Promise.resolve([]).then(ok);
  const db = {
    select: () => {
      state.queries++;
      return chain;
    },
  } as unknown as Db;
  return { db, state };
}

const get = (q: string, ip: string) =>
  new Request(`http://localhost/api/search?q=${encodeURIComponent(q)}`, {
    headers: { "x-forwarded-for": ip },
  });

describe("GET /api/search", () => {
  it("limits project lookups per visitor and still answers with site results", async () => {
    const { db, state } = countingDb();
    const lookups = createRateLimiter({ limit: 2, windowMs: 60_000 });
    for (let i = 0; i < 4; i++) {
      const res = await searchRequest(get("servo", "203.0.113.7"), db, lookups);
      expect(res.status).toBe(200);
      const { results } = (await res.json()) as { results: { kind: string }[] };
      expect(results.some((r) => r.kind === "lesson")).toBe(true);
    }
    expect(state.queries).toBe(2);
    // Another visitor has a limit of their own.
    await searchRequest(get("servo", "198.51.100.2"), db, lookups);
    expect(state.queries).toBe(3);
  });

  it("does not count empty queries", async () => {
    const { db, state } = countingDb();
    const lookups = createRateLimiter({ limit: 1, windowMs: 60_000 });
    await searchRequest(get("  ", "203.0.113.7"), db, lookups);
    await searchRequest(get("servo", "203.0.113.7"), db, lookups);
    expect(state.queries).toBe(1);
  });

  it("counts /search page lookups against the same limit as the API", async () => {
    const { db, state } = countingDb();
    const lookups = createRateLimiter({ limit: 1, windowMs: 60_000 });
    const page = { headers: new Headers({ "x-forwarded-for": "203.0.113.7" }) };
    await limitedSearch(db, "servo", page, lookups, 40);
    await searchRequest(get("servo", "203.0.113.7"), db, lookups);
    await limitedSearch(db, "servo", page, lookups, 40);
    expect(state.queries).toBe(1);
  });
});
