"use client";
import Link from "next/link";
import { useState } from "react";
import { call } from "@/components/api";
import { button, fmtDate, input } from "@/components/ui";
import type { ReportReason } from "@/db/schema";
import type { ReportAction } from "./repo";

export interface QueuedReport {
  id: string;
  reason: ReportReason;
  note: string;
  createdAt: string;
  reporter: string;
  project: { id: string; name: string; isPublic: boolean } | null;
  handle: string | null;
  owner: string;
  ownerId: string;
  ownerSuspended: boolean;
}

const ACTIONS: { action: ReportAction; label: string; project?: boolean }[] = [
  { action: "dismiss", label: "Dismiss" },
  { action: "unpublish", label: "Unpublish" },
  { action: "delete", label: "Delete project", project: true },
  { action: "suspend", label: "Suspend owner" },
];

export function ReportQueue({ reports }: { reports: QueuedReport[] }) {
  const [items, setItems] = useState(reports);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ text: string; error?: boolean }>();

  const act = async (r: QueuedReport, action: ReportAction) => {
    if (
      action === "delete" &&
      !window.confirm(`Delete "${r.project?.name}"? This cannot be undone.`)
    )
      return;
    const res = await call(`/api/admin/reports/${r.id}`, {
      method: "POST",
      body: { action, reason: reasons[r.id] ?? "" },
    });
    if (!res.ok) return setMsg({ text: res.error, error: true });
    // Acting on a report closes the other open reports about the same thing.
    setItems((xs) =>
      xs.filter((x) =>
        action === "dismiss"
          ? x.id !== r.id
          : x.id !== r.id &&
            !(r.project ? x.project?.id === r.project.id : !x.project && x.ownerId === r.ownerId),
      ),
    );
    setMsg({ text: `Done: ${action}.` });
  };

  return (
    <div className="flex flex-col gap-4 text-sm">
      {msg && (
        <p
          role={msg.error ? "alert" : "status"}
          className={msg.error ? "text-red-400" : "text-stone-300"}
        >
          {msg.text}
        </p>
      )}
      {items.length === 0 ? (
        <p className="text-stone-400" data-testid="no-reports">
          No open reports.
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="report-list">
          {items.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded-md border border-stone-800 p-3">
              <p>
                <span className="font-medium">
                  {r.project ? (
                    <>
                      Project{" "}
                      <Link
                        href={`/playground?project=${r.project.id}`}
                        className="text-sprout hover:underline"
                      >
                        {r.project.name}
                      </Link>
                    </>
                  ) : (
                    <>
                      Profile{" "}
                      {r.handle && (
                        <Link href={`/u/${r.handle}`} className="text-sprout hover:underline">
                          @{r.handle}
                        </Link>
                      )}
                    </>
                  )}
                </span>{" "}
                <span className="text-stone-400">
                  by {r.owner}
                  {r.ownerSuspended && " (suspended)"}
                </span>
              </p>
              <p>
                <span className="rounded bg-stone-800 px-1.5 text-xs">{r.reason}</span>{" "}
                <span className="text-stone-300">{r.note}</span>
              </p>
              <p className="text-xs text-stone-500">
                Reported by {r.reporter} · {fmtDate(r.createdAt)}
              </p>
              <label className="flex flex-col gap-1">
                <span className="text-stone-300">Reason for your decision</span>
                <input
                  value={reasons[r.id] ?? ""}
                  onChange={(e) => setReasons((x) => ({ ...x, [r.id]: e.target.value }))}
                  maxLength={500}
                  className={input}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                {ACTIONS.filter((a) => !a.project || r.project).map((a) => (
                  <button
                    key={a.action}
                    type="button"
                    className={button}
                    onClick={() => void act(r, a.action)}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
