"use client";
import type { Checkpoints, Project } from "@iotsprout/circuit";
import { describeCheckpoint } from "@iotsprout/circuit";
import { useEffect, useId, useRef, useState } from "react";
import { checkWork, type CheckOutcome } from "./check";

/**
 * "Check my work": runs the step's checkpoints against the learner's project and lists each
 * check with whether it passed and why not. `onPass` marks the step done.
 */
export function CheckPanel({
  checks,
  current,
  done,
  last,
  onPass,
}: {
  checks: Checkpoints;
  current(): Project | undefined;
  /** Already passed before (the checklist starts collapsed into "passed"). */
  done: boolean;
  last: boolean;
  onPass(): void;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<CheckOutcome>();
  const abort = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => abort.current?.abort(), []);

  const run = async () => {
    const project = current();
    if (!project) return;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    setOutcome(undefined);
    let result: CheckOutcome;
    try {
      result = await checkWork(project, checks, undefined, ctrl.signal);
    } catch {
      return; // stopped: the step changed or the page closed
    } finally {
      if (abort.current === ctrl) setBusy(false);
    }
    if (abort.current !== ctrl) return;
    setOutcome(result);
    if (result.kind === "graded" && result.passed) onPass();
  };

  const passedCount =
    outcome?.kind === "graded" ? outcome.results.filter((r) => r.passed).length : 0;

  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-md border border-stone-800 p-3 text-sm"
      data-testid="check"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h3 id={id} className="font-semibold text-stone-100">
          Check your work
        </h3>
        <button
          type="button"
          onClick={() => void run()}
          disabled={busy}
          className="rounded-md bg-sprout px-3 py-1 font-medium text-ink hover:bg-sprout-deep focus-visible:ring-2 focus-visible:ring-signal focus-visible:outline-none disabled:opacity-60"
        >
          {busy ? "Checking…" : "Check my work"}
        </button>
        {done && !outcome && <span className="text-sprout">Passed before.</span>}
      </div>

      {!outcome && !busy && (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-stone-400">
          {checks.rules.map((r, i) => (
            <li key={i}>{describeCheckpoint(r)}</li>
          ))}
        </ul>
      )}

      <div role="status" aria-live="polite" data-testid="check-result">
        {busy && <p className="text-stone-400">Compiling and running your sketch…</p>}
        {outcome?.kind === "error" && <p className="text-red-400">{outcome.message}</p>}
        {outcome?.kind === "graded" && (
          <>
            <p className={outcome.passed ? "font-medium text-sprout" : "font-medium text-signal"}>
              {outcome.passed
                ? last
                  ? "All checks passed. Lesson complete!"
                  : "All checks passed. The next step is unlocked."
                : `${passedCount} of ${outcome.results.length} checks passed. Fix the ones marked ✗ and check again.`}
            </p>
            <ul className="mt-2 flex flex-col gap-2" data-testid="check-list">
              {outcome.results.map((r, i) => (
                <li key={i} className="flex gap-2" data-passed={r.passed}>
                  <span aria-hidden className={r.passed ? "text-sprout" : "text-red-400"}>
                    {r.passed ? "✓" : "✗"}
                  </span>
                  <span>
                    <span className="sr-only">{r.passed ? "Passed: " : "Failed: "}</span>
                    <span className="text-stone-100">{r.label}</span>
                    {!r.passed && <span className="block text-stone-400">{r.reason}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
