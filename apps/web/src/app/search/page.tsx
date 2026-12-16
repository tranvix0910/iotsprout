import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { input, Page, primary } from "@/components/ui";
import { getDb } from "@/db";
import { limitedSearch, projectLookups } from "@/features/search/handlers";
import { KIND_LABEL } from "@/features/search/kinds";

export const metadata: Metadata = { title: "Search" };

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <>
      <SiteHeader title="Search" />
      <Page title="Search">
        <Suspense fallback={<p className="text-stone-400">Searching…</p>}>
          <Results searchParams={props.searchParams} />
        </Suspense>
      </Page>
    </>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  await connection();
  const raw = (await searchParams).q;
  const q = ((Array.isArray(raw) ? raw[0] : raw) ?? "").slice(0, 100);
  // Same per-visitor limit on project lookups as /api/search.
  const results = q.trim()
    ? await limitedSearch(getDb(), q, { headers: await headers() }, projectLookups, 40)
    : [];
  return (
    <div className="flex flex-col gap-4">
      <form role="search" action="/search" className="flex gap-2">
        <label htmlFor="search-q" className="sr-only">
          Search
        </label>
        <input
          id="search-q"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="servo, button, lcd, traffic light…"
          className={`${input} w-80`}
        />
        <button type="submit" className={primary}>
          Search
        </button>
      </form>
      {q.trim() && (
        <p role="status" className="text-sm text-stone-400">
          {results.length} {results.length === 1 ? "result" : "results"} for &ldquo;{q}&rdquo;
        </p>
      )}
      <ul className="flex flex-col gap-3" data-testid="search-results">
        {results.map((r) => (
          <li key={`${r.kind}:${r.href}:${r.title}`} className="flex flex-col">
            <span>
              <span className="mr-2 rounded bg-stone-800 px-1.5 text-xs">{KIND_LABEL[r.kind]}</span>
              <Link href={r.href} className="font-medium text-sprout hover:underline">
                {r.title}
              </Link>
            </span>
            <span className="text-sm text-stone-400">{r.summary}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
