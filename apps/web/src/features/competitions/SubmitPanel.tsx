"use client";
import Link from "next/link";
import { useState } from "react";
import type { Competition } from "./list";

type Outcome =
  | { kind: "accepted"; timeMs: number; best: number; results: Row[] }
  | { kind: "rejected"; results: Row[] }
  | { kind: "error"; message: string };
interface Row {
  label: string;
  passed: boolean;
  reason: string;
}

const secs = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

/**
 * Submits the sketch in the editor to a competition's leaderboard. Only the code is sent; the
 * server runs it in the official robot and arena and decides the time.
 */
export function SubmitPanel({ competition, code }: { competition: Competition; code: string }) {
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Outcome>();

  const send = async () => {
    setBusy(true);
    setOut(undefined);
    try {
      const r = await fetch(`/api/competitions/${competition.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const b = (await r.json()) as {
        accepted?: boolean;
        timeMs?: number;
        best?: number;
        results?: Row[];
        error?: string;
      };
      if (!r.ok) setOut({ kind: "error", message: b.error ?? `HTTP ${r.status}` });
      else if (b.accepted)
        setOut({ kind: "accepted", timeMs: b.timeMs!, best: b.best!, results: b.results ?? [] });
      else setOut({ kind: "rejected", results: b.results ?? [] });
    } catch {
      setOut({ kind: "error", message: "Could not reach the server." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Competition"
      className="flex flex-col gap-2 text-sm"
      data-testid="submit-panel"
    >
      <h3 className="font-semibold text-stone-200">Competition: {competition.title}</h3>
      <p className="text-xs text-stone-400">
        The server runs your sketch in the official robot and arena for {competition.runMs / 1000}{" "}
        s. {competition.measures}; lower is better.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void send()}
          className="rounded-md bg-sprout px-3 py-1 font-medium text-ink hover:bg-sprout-deep disabled:opacity-50"
          data-testid="submit-run"
        >
          {busy ? "Checking your run…" : "Submit run"}
        </button>
        <Link href={`/robotics/competitions#${competition.id}`} className="text-sprout underline">
          Leaderboard
        </Link>
      </div>
      {out && (
        <div role="status" data-testid="submit-result" data-outcome={out.kind}>
          {out.kind === "error" ? (
            <p className="text-amber-300">{out.message}</p>
          ) : (
            <>
              <p className={out.kind === "accepted" ? "text-sprout" : "text-amber-300"}>
                {out.kind === "accepted"
                  ? `Accepted: ${secs(out.timeMs)}. Your best is ${secs(out.best)}.`
                  : "Not accepted: every check must pass."}
              </p>
              <ul className="mt-1 flex flex-col gap-0.5 text-xs">
                {out.results.map((r) => (
                  <li key={r.label} className={r.passed ? "text-stone-300" : "text-amber-300"}>
                    {r.passed ? "✓" : "✗"} {r.label}: {r.reason}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
