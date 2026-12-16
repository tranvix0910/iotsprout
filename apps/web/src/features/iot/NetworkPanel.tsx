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
      <p data-testid="network-state" data-mode={state.mode} className="text-stone-400">
        {describeLink(state)}{" "}
        <a href="/dashboard" className="text-sprout underline">
          Open the dashboard
        </a>
      </p>
      <form onSubmit={send} className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1">
          <span className="text-stone-400">Topic</span>
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            aria-label="Topic"
            className="w-32 rounded-md bg-stone-900 px-2 py-1 font-mono"
          />
        </label>
        <input
          value={payload}
          onChange={(e) => setPayload(e.target.value)}
          aria-label="Message"
          placeholder="Message"
          className="min-w-0 flex-1 rounded-md bg-stone-900 px-2 py-1 font-mono"
        />
        <label className="flex items-center gap-1 text-stone-400">
          <input type="checkbox" checked={retain} onChange={(e) => setRetain(e.target.checked)} />
          Retain
        </label>
        <button
          type="submit"
          disabled={!link}
          className="rounded-md border border-stone-600 px-3 py-1 font-medium focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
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
          <li key={`${m.at}-${i}`}>
            <span className="text-stone-400">{new Date(m.at).toLocaleTimeString()}</span>{" "}
            <span className="text-sprout">{m.topic}</span> {m.text}
            {m.retain && <span className="text-stone-400"> (retained)</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
