/**
 * Fixed-window counter per key (a user id or an email address).
 * shortcut: memory of one server process; with several instances each counts on its own,
 * so move it to the database or Redis when the app runs on more than one.
 */
export function createRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }) {
  const hits = new Map<string, { start: number; count: number }>();
  return {
    /** Counts one action; false when `key` is over the limit for the current window. */
    hit(key: string, now = Date.now()): boolean {
      if (hits.size > 10_000)
        for (const [k, v] of hits) if (now - v.start >= windowMs) hits.delete(k);
      const h = hits.get(key);
      if (!h || now - h.start >= windowMs) {
        hits.set(key, { start: now, count: 1 });
        return true;
      }
      h.count++;
      return h.count <= limit;
    },
    /** True when the next hit for `key` would be refused. Counts nothing. */
    blocked(key: string, now = Date.now()): boolean {
      const h = hits.get(key);
      return !!h && now - h.start < windowMs && h.count >= limit;
    },
  };
}
export type RateLimiter = ReturnType<typeof createRateLimiter>;
