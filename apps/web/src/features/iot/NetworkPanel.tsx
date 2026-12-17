"use client";
import { useState, type FormEvent } from "react";
import { describeLink, useIotLink, useMessages } from "./useIotLink";

/**
 * The playground's Network tab: where the user's MQTT messages go, the latest ones, and a
 * form to publish as a dashboard would. Sketches using IoTSproutMQTT send and receive here.
 */
export function NetworkPanel() {
  const { link, state } = useIotLink();
  const messages = useMessages(link);
  const [topic, setTopic] = useState("cmd");
  const [payload, setPayload] = useState("");
  const [retain, setRetain] = useState(false);

  const send = (e: FormEvent) => {
    e.preventDefault();
    const t = topic.trim();
    if (!t || /[+#]/.test(t)) return;
    link?.publish(t, payload, retain);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 text-sm">
      <p data-testid="network-state" data-mode={state.mode} className="text-xs text-stone-400">
        {describeLink(state)}{" "}
        <a href="/dashboard" className="text-sprout underline">
          Open the dashboard
        </a>
      </p>
      <form onSubmit={send} className="flex flex-wrap items-center gap-2">
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          aria-label="Topic"
          placeholder="topic"
          className={`${field} w-28 shrink-0`}
        />
        <input
          value={payload}
          onChange={(e) => setPayload(e.target.value)}
          aria-label="Message"
          placeholder="Message"
          className={`${field} min-w-24 flex-1`}
        />
        <label className="flex items-center gap-1 text-xs text-stone-400">
          <input type="checkbox" checked={retain} onChange={(e) => setRetain(e.target.checked)} />
          Retain
        </label>
        <button
          type="submit"
          disabled={!link}
          className="h-8 rounded-md bg-sprout px-3 font-medium text-ink hover:bg-sprout-deep disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-signal focus-visible:outline-none"
        >
          Publish
        </button>
      </form>
      <ol
        data-testid="network-log"
        aria-label="Messages"
        className="min-h-0 flex-1 overflow-auto rounded-md bg-stone-900 p-2 font-mono text-xs"
      >
        {messages.length === 0 && (
          <li className="text-stone-400">No messages yet. Run a sketch that uses IoTSproutMQTT.</li>
        )}
        {messages.map((m, i) => (
          <li
            key={`${m.at}-${i}`}
            className="grid grid-cols-[auto_minmax(0,10rem)_1fr] gap-x-3 border-b border-stone-800/60 py-0.5"
          >
            <span className="text-stone-500">
              {new Date(m.at).toLocaleTimeString()}
              <span className="sr-only"> </span>
            </span>
            <span className="truncate text-sprout">
              {m.topic}
              <span className="sr-only"> </span>
            </span>
            <span className="break-all text-stone-200">
              {m.text}
              {m.retain && <span className="text-stone-500"> (retained)</span>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const field =
  "h-8 rounded-md border border-stone-600 bg-stone-950 px-2 font-mono text-stone-100 placeholder:text-stone-500 focus-visible:border-sprout focus-visible:ring-2 focus-visible:ring-sprout/40 focus-visible:outline-none";
