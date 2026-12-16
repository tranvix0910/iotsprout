import type { Db } from "@/db";
import { createRateLimiter, type RateLimiter } from "../auth/rateLimit";
import { clientAddress } from "../editor/compileProxy";
import { catalog } from "../lessons/catalog";
import { buildIndex, searchIndex, searchPublicProjects, words, type SearchResult } from "./search";

let index: ReturnType<typeof buildIndex> | undefined;
/** Built once per server process: content only changes with a deploy. */
export const siteIndex = () => (index ??= buildIndex(catalog()));

/** Site results first, then public projects; `db` undefined means no projects. */
export async function search(db: Db | undefined, q: string, limit = 20): Promise<SearchResult[]> {
  const query = q.slice(0, 100);
  const site = searchIndex(siteIndex(), query, limit);
  const shared = db ? await searchPublicProjects(db, query, Math.min(10, limit)) : [];
  return [...site, ...shared];
}

/** Project lookups (database queries) per visitor address per minute, for /search and its API. */
export const projectLookups = createRateLimiter({ limit: 60, windowMs: 60_000 });

/**
 * Anyone may search, so project lookups are limited per visitor address; over the limit the
 * answer has site results only instead of an error.
 */
export function limitedSearch(
  db: Db | undefined,
  q: string,
  from: { headers: Headers },
  lookups: RateLimiter,
  limit: number,
): Promise<SearchResult[]> {
  const withProjects = db && words(q).length > 0 && lookups.hit(clientAddress(from));
  return search(withProjects ? db : undefined, q, limit);
}

/** GET /api/search?q=. */
export async function searchRequest(
  request: Request,
  db: Db | undefined,
  lookups: RateLimiter,
): Promise<Response> {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  return Response.json({ results: await limitedSearch(db, q, request, lookups, 12) });
}
