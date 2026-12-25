"use client";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { KIND_LABEL, type SearchResult } from "./kinds";

/**
 * The header's search button and Cmd/Ctrl+K dialog: a combobox whose options are the results.
 * Arrow keys move, Enter opens, Escape closes; Enter with nothing picked opens the results page.
 */
export function QuickSearch() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [active, setActive] = useState(-1);

  const open = () => {
    if (!dialog.current?.open) dialog.current?.showModal();
    field.current?.select();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const term = q.trim();
    if (!term) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal })
        .then((r) => r.json() as Promise<{ results: SearchResult[] }>)
        .then((r) => {
          setResults(r.results);
          setActive(-1);
        })
        .catch(() => undefined);
    }, 120);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q]);

  const shown = q.trim() ? results : [];
  const go = (href: string) => {
    dialog.current?.close();
    router.push(href);
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-keyshortcuts="Control+K Meta+K"
        aria-label="Quick search (Ctrl+K)"
        className="rounded-md border border-stone-700 px-2 py-0.5 text-stone-400 hover:text-stone-100 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
      >
        Search <kbd className="ml-1 hidden text-xs text-stone-400 md:inline">Ctrl K</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label="Quick search"
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
        className="mx-auto mt-24 w-full max-w-xl rounded-lg border border-stone-700 bg-ink p-0 text-stone-100 backdrop:bg-black/60"
      >
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            const pick = shown[active];
            if (pick) go(pick.href);
            else if (q.trim()) go(`/search?q=${encodeURIComponent(q.trim())}`);
          }}
        >
          <input
            ref={field}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(-1); // a pick from the old results must not survive new typing
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, shown.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, -1));
              }
            }}
            role="combobox"
            aria-expanded={shown.length > 0}
            aria-controls={`${id}-list`}
            aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
            aria-autocomplete="list"
            aria-label="Quick search"
            placeholder="Search lessons, parts, examples and projects"
            className="w-full border-b border-stone-700 bg-transparent px-4 py-3 outline-none"
          />
        </form>
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label="Results"
          className="max-h-96 overflow-auto"
        >
          {shown.map((r, i) => (
            <li
              key={`${r.kind}:${r.href}:${r.title}`}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => go(r.href)}
              className={`flex cursor-pointer flex-col px-4 py-2 ${i === active ? "bg-stone-800" : ""}`}
            >
              <span>
                <span className="mr-2 text-xs text-stone-400">{KIND_LABEL[r.kind]}</span>
                {r.title}
              </span>
              <span className="text-sm text-stone-400">{r.summary}</span>
            </li>
          ))}
        </ul>
        {q.trim() && shown.length === 0 && (
          <p className="px-4 py-3 text-sm text-stone-400">No results yet. Press Enter to search.</p>
        )}
      </dialog>
    </>
  );
}
