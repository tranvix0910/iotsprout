import type { Db } from "@/db";
import { catalog } from "../lessons/catalog";
import { buildIndex, searchIndex, searchPublicProjects, type SearchResult } from "./search";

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
