"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  LOCAL_KEY,
  MAX_WIDGETS,
  STARTER_WIDGETS,
  parseWidgets,
  type Widget,
  type WidgetKind,
} from "./dashboard";
import { DeviceCredentials } from "./DeviceCredentials";
import { WidgetView } from "./widgets";
import { describeLink, useIotLink, useMessages } from "./useIotLink";

type Store = "loading" | "account" | "browser";
const SAVE_DELAY_MS = 500;

function loadLocal(): Widget[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return (raw && parseWidgets(JSON.parse(raw))) || STARTER_WIDGETS;
  } catch {
    return STARTER_WIDGETS;
  }
}

/**
 * The device dashboard: widgets bound to topics in the user's MQTT space, live over the
 * broker's WebSocket (or the in-page network when no broker is reachable). Signed in, the
 * layout is saved to the account; signed out, to this browser.
 */
export default function Dashboard() {
  const { link, state } = useIotLink();
  const messages = useMessages(link, 200);
  const [widgets, setWidgets] = useState<Widget[]>();
  const [store, setStore] = useState<Store>("loading");
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let next: { store: Store; widgets: Widget[] } = { store: "browser", widgets: loadLocal() };
      try {
        const res = await fetch("/api/dashboard");
        const body = (await res.json()) as { signedIn: boolean; widgets?: unknown[] | null };
        if (res.ok && body.signedIn)
          next = {
            store: "account",
            widgets: body.widgets === null ? STARTER_WIDGETS : (parseWidgets(body.widgets) ?? []),
          };
      } catch {
        // Offline or no server: keep the browser copy.
      }
      if (cancelled) return;
      setStore(next.store);
      setWidgets(next.widgets);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Save each change after a short pause, to the account or this browser.
  useEffect(() => {
    if (!widgets || store === "loading") return;
    if (!loaded.current) {
      loaded.current = true;
      return;
    }
    const t = setTimeout(async () => {
      setError(undefined);
      if (store === "browser") {
        try {
          localStorage.setItem(LOCAL_KEY, JSON.stringify(widgets));
        } catch {
          setError("This browser could not keep the dashboard.");
        }
        return;
      }
      try {
        const res = await fetch("/api/dashboard", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ widgets }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as {
            error?: string;
            issues?: string[];
          };
          setError(
            [body.error ?? `Saving failed (HTTP ${res.status}).`, ...(body.issues ?? [])].join(" "),
          );
        }
      } catch {
        setError("Could not reach the server to save.");
      }
    }, SAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [widgets, store]);

  if (!widgets) return <p className="text-stone-400">Loading the dashboard…</p>;

  const remove = (id: string) => setWidgets(widgets.filter((w) => w.id !== id));
  const move = (id: string, by: -1 | 1) => {
    const i = widgets.findIndex((w) => w.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= widgets.length) return;
    const next = [...widgets];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setWidgets(next);
  };

  return (
    <>
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-2xl font-bold">Device dashboard</h1>
        <p data-testid="link-state" data-mode={state.mode} className="text-sm text-stone-400">
          {describeLink(state)}
        </p>
        <button
          type="button"
          onClick={() => setEditing((e) => !e)}
          className="ml-auto rounded-md border border-stone-600 px-3 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
        >
          {editing ? "Done" : "Edit widgets"}
        </button>
      </div>
      <p className="text-sm text-stone-400">
        Topics are inside your own space: a widget on <code>garden/moisture</code> shows what a
        sketch publishes with <code>mqtt.publish(&quot;garden/moisture&quot;, …)</code>.{" "}
        {store === "account" ? "Saved to your account." : "Saved in this browser."}
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      {editing && widgets.length < MAX_WIDGETS && (
        <AddWidget taken={widgets.map((w) => w.id)} onAdd={(w) => setWidgets([...widgets, w])} />
      )}
      {widgets.length === 0 && (
        <p className="text-stone-400">No widgets yet. Choose Edit widgets to add one.</p>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="widgets">
        {widgets.map((w) => (
          <li
            key={w.id}
            data-widget={w.id}
            data-kind={w.kind}
            className="flex flex-col gap-2 rounded-lg border border-stone-800 bg-stone-900/60 p-4"
          >
            <div className="flex items-baseline gap-2">
              <h2 className="font-semibold text-stone-100">{w.title}</h2>
              <code className="truncate text-xs text-stone-400">{w.topic}</code>
            </div>
            <WidgetView
              widget={w}
              messages={messages}
              publish={(payload) => link?.publish(w.topic, payload, true)}
            />
            {editing && (
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => move(w.id, -1)}
                  aria-label={`Move ${w.title} earlier`}
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={() => move(w.id, 1)}
                  aria-label={`Move ${w.title} later`}
                >
                  →
                </button>
                <button
                  type="button"
                  onClick={() => remove(w.id)}
                  className="ml-auto text-red-400"
                  aria-label={`Remove ${w.title}`}
                >
                  Remove
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <DeviceCredentials />
    </>
  );
}

const KINDS: { kind: WidgetKind; label: string }[] = [
  { kind: "gauge", label: "Gauge" },
  { kind: "chart", label: "Chart" },
  { kind: "switch", label: "Switch" },
  { kind: "text", label: "Text" },
];

function AddWidget({ taken, onAdd }: { taken: string[]; onAdd(w: Widget): void }) {
  const [kind, setKind] = useState<WidgetKind>("gauge");
  const [title, setTitle] = useState("");
  const [topic, setTopic] = useState("");
  const [min, setMin] = useState("0");
  const [max, setMax] = useState("100");
  const [unit, setUnit] = useState("");
  const [problem, setProblem] = useState<string>();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    let id =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 30) || kind;
    for (let n = 2; taken.includes(id); n++) id = `${id.replace(/-\d+$/, "")}-${n}`;
    const candidate = { id, kind, title, topic, min: Number(min), max: Number(max), unit };
    const parsed = parseWidgets([candidate]);
    if (!parsed) {
      setProblem(
        !title.trim()
          ? "Give the widget a title."
          : !topic.trim() || /[+#]/.test(topic)
            ? "Give it a topic without + or #."
            : "For a gauge, max must be above min.",
      );
      return;
    }
    setProblem(undefined);
    onAdd(parsed[0]!);
    setTitle("");
    setTopic("");
  };

  const field =
    "h-9 rounded-md border border-stone-600 bg-stone-950 px-2 text-stone-100 focus-visible:border-sprout focus-visible:ring-2 focus-visible:ring-sprout/40 focus-visible:outline-none";
  return (
    <form
      onSubmit={submit}
      aria-label="Add a widget"
      className="flex flex-wrap items-end gap-3 rounded-lg border border-stone-800 bg-stone-900/60 p-4 text-sm text-stone-300"
    >
      <label className="flex flex-col gap-1">
        Kind
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as WidgetKind)}
          className={field}
        >
          {KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        Title
        <input
          value={title}
          placeholder="Soil moisture"
          onChange={(e) => setTitle(e.target.value)}
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        Topic
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="garden/moisture"
          className={`${field} font-mono`}
        />
      </label>
      {kind === "gauge" && (
        <>
          <label className="flex w-20 flex-col gap-1">
            Min
            <input
              type="number"
              value={min}
              onChange={(e) => setMin(e.target.value)}
              className={field}
            />
          </label>
          <label className="flex w-20 flex-col gap-1">
            Max
            <input
              type="number"
              value={max}
              onChange={(e) => setMax(e.target.value)}
              className={field}
            />
          </label>
        </>
      )}
      {(kind === "gauge" || kind === "chart") && (
        <label className="flex w-20 flex-col gap-1">
          Unit
          <input value={unit} onChange={(e) => setUnit(e.target.value)} className={field} />
        </label>
      )}
      <button
        type="submit"
        className="h-9 rounded-md bg-sprout px-3 font-medium text-ink hover:bg-sprout-deep focus-visible:ring-2 focus-visible:ring-signal focus-visible:outline-none"
      >
        Add widget
      </button>
      {problem && (
        <p role="alert" className="w-full text-red-400">
          {problem}
        </p>
      )}
    </form>
  );
}
