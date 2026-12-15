"use client";
import Link from "next/link";
import { useState } from "react";

export interface ListedProject {
  id: string;
  name: string;
  isPublic: boolean;
  updatedAt: string;
}

/** The user's projects with open, rename and delete. */
export function ProjectList({ initial }: { initial: ListedProject[] }) {
  const [items, setItems] = useState(initial);
  const [editing, setEditing] = useState<string>();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string>();

  const call = async (url: string, init: RequestInit) => {
    setError(undefined);
    try {
      const res = await fetch(url, { ...init, headers: { "content-type": "application/json" } });
      if (res.ok) return res;
      const body = (await res.json().catch(() => undefined)) as { error?: string } | undefined;
      setError(body?.error ?? `That did not work (HTTP ${res.status}).`);
    } catch {
      setError("Could not reach the server.");
    }
    return undefined;
  };

  const rename = async (id: string) => {
    const name = draft.trim();
    if (!name) return;
    if (await call(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify({ name }) })) {
      setItems((xs) => xs.map((x) => (x.id === id ? { ...x, name } : x)));
      setEditing(undefined);
    }
  };

  const remove = async (p: ListedProject) => {
    if (!window.confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
    if (await call(`/api/projects/${p.id}`, { method: "DELETE" }))
      setItems((xs) => xs.filter((x) => x.id !== p.id));
  };

  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/playground"
        className={`${button} self-start bg-sprout text-ink hover:bg-sprout-deep`}
      >
        New project
      </Link>
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}
      {items.length === 0 ? (
        <p className="text-stone-400">
          No saved projects yet. Open the playground, build something and press Save.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-stone-800" data-testid="project-list">
          {items.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
              {editing === p.id ? (
                <form
                  className="flex flex-1 gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void rename(p.id);
                  }}
                >
                  <label htmlFor={`name-${p.id}`} className="sr-only">
                    New name
                  </label>
                  <input
                    id={`name-${p.id}`}
                    value={draft}
                    maxLength={100}
                    autoFocus
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && setEditing(undefined)}
                    className="flex-1 rounded-md border border-stone-600 bg-stone-900 px-2 py-1"
                  />
                  <button type="submit" className={button}>
                    Save name
                  </button>
                  <button type="button" onClick={() => setEditing(undefined)} className={button}>
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <Link
                    href={`/playground?project=${p.id}`}
                    className="flex-1 font-medium text-stone-100 hover:text-sprout"
                  >
                    {p.name}
                  </Link>
                  {p.isPublic && <span className="text-xs text-signal">Public</span>}
                  <time dateTime={p.updatedAt} className="text-xs text-stone-400">
                    {new Date(p.updatedAt).toLocaleString("en", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </time>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(p.id);
                      setDraft(p.name);
                    }}
                    className={button}
                    aria-label={`Rename ${p.name}`}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(p)}
                    className={`${button} text-red-300`}
                    aria-label={`Delete ${p.name}`}
                  >
                    Delete
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const button =
  "rounded-md border border-stone-600 px-3 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none";
