"use client";
import { useId, useRef, useState } from "react";
import { call } from "@/components/api";
import { button, input, primary } from "@/components/ui";
import type { ReportReason } from "@/db/schema";

const REASONS: [ReportReason, string][] = [
  ["spam", "Spam or advertising"],
  ["offensive", "Offensive or abusive"],
  ["personal-info", "Shares someone's personal information"],
  ["copyright", "Copied without permission"],
  ["other", "Something else"],
];

/** "Report" opens a small dialog with a reason; the admin queue receives it. */
export function ReportButton({
  target,
  signedIn,
}: {
  target: { projectId: string } | { handle: string };
  signedIn: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [reason, setReason] = useState<ReportReason>("spam");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean }>();

  const send = async () => {
    setBusy(true);
    const r = await call("/api/reports", { method: "POST", body: { ...target, reason, note } });
    setBusy(false);
    if (!r.ok) return setMsg({ text: r.error, error: true });
    setMsg({ text: "Thanks. An admin will look at your report." });
    dialog.current?.close();
  };

  if (!signedIn) return null;
  return (
    <>
      <button
        type="button"
        className={button}
        onClick={() => {
          setMsg(undefined);
          dialog.current?.showModal();
        }}
      >
        Report
      </button>
      {msg && (
        <span
          role={msg.error ? "alert" : "status"}
          className={msg.error ? "text-red-400" : "text-stone-400"}
        >
          {msg.text}
        </span>
      )}
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        className="m-auto w-full max-w-md rounded-lg border border-stone-700 bg-ink p-5 text-stone-100 backdrop:bg-black/60"
      >
        <form
          method="dialog"
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <h2 id={`${id}-title`} className="text-lg font-semibold">
            Report this {"projectId" in target ? "project" : "profile"}
          </h2>
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-sm text-stone-300">What is wrong?</legend>
            {REASONS.map(([value, label]) => (
              <label key={value} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={`${id}-reason`}
                  value={value}
                  checked={reason === value}
                  onChange={() => setReason(value)}
                  className="accent-sprout"
                />
                {label}
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-stone-300">Details (optional)</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={1000}
              rows={3}
              className={input}
            />
          </label>
          {msg?.error && (
            <p role="alert" className="text-sm text-red-400">
              {msg.text}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className={button} onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button type="submit" className={primary} disabled={busy}>
              Send report
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
