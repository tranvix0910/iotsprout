"use client";
import type { Checkpoints, Project } from "@iotsprout/circuit";
import type { QuizQuestion } from "@iotsprout/content";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import { CollapseButton, PanelRail, Splitter, useCollapsed } from "@/components/Splitter";
import { CheckPanel } from "./CheckPanel";
import { clearLessonDraft } from "./LessonWorkbench";
import { Quiz } from "./Quiz";
import { useProgress } from "./useProgress";

// The canvas, web components and simulator worker only exist in the browser.
const LessonWorkbench = dynamic(() => import("./LessonWorkbench"), {
  ssr: false,
  loading: () => <p className="p-6 text-stone-400">Loading the playground…</p>,
});

export interface PlayerStep {
  number: number;
  title: string;
  /** Rendered on the server from the step's Markdown. */
  body: ReactNode;
  hint: ReactNode | undefined;
  /** What "Check my work" runs on this step; undefined when the step has nothing to check. */
  checks: Checkpoints | undefined;
}

/**
 * Steps on the left, playground on the right. `?step=N` picks the step, so a step can be
 * linked and "Continue" can land on it; without it the learner's last step opens.
 */
export function LessonPlayer({
  lessonId,
  courseHref,
  nextLessonHref,
  intro,
  steps,
  quiz,
  start,
  solution,
}: {
  lessonId: string;
  courseHref: string;
  nextLessonHref: string | undefined;
  intro: ReactNode;
  steps: PlayerStep[];
  quiz: QuizQuestion[];
  start: Project;
  solution: Project;
}) {
  const params = useSearchParams();
  // Next keeps recently visited pages mounted but hidden, so ids must be unique per page.
  const headingId = useId();
  const panel = useRef<HTMLElement>(null);
  const [hidden, setHidden] = useCollapsed("lesson");
  const progress = useProgress();
  const saved = progress.map[lessonId];
  const [picked, setPicked] = useState<number>();
  const wanted = picked ?? (Number(params.get("step")) || saved?.current || 1);
  const done = new Set(saved?.steps ?? []);
  const reach = reachable(steps, done);
  const n = Math.min(Math.max(1, Math.trunc(wanted)), reach);
  const step = steps[n - 1]!;
  const last = n === steps.length;
  const current = useRef<(() => Project) | undefined>(undefined);
  const onCurrent = useCallback((get: (() => Project) | undefined) => {
    current.current = get;
  }, []);
  // A step with checks is done (and Next unlocks) only once "Check my work" passes.
  const locked = !!step.checks && !done.has(n);
  const finished = done.size >= steps.length && steps.every((s) => done.has(s.number));

  const [shown, setShown] = useState<Record<number, "hint" | "solution">>({});
  const [loaded, setLoaded] = useState<{ project: Project | undefined; version: number }>({
    project: undefined,
    version: 0,
  });

  const go = (to: number, markDone?: number) => {
    setPicked(to);
    progress.update(lessonId, { current: to, done: markDone ? [markDone] : [] });
    const url = new URL(window.location.href);
    url.searchParams.set("step", String(to));
    window.history.replaceState(null, "", url);
    panel.current?.scrollTo({ top: 0 });
  };

  const load = (project: Project, question: string) => {
    if (!window.confirm(question)) return;
    clearLessonDraft(lessonId);
    setLoaded((l) => ({ project, version: l.version + 1 }));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <PanelRail
        label="Lesson"
        icon="📖"
        onOpen={() => setHidden(false)}
        className={hidden ? "hidden lg:flex" : "hidden"}
      />
      <section
        ref={panel}
        aria-label="Lesson steps"
        className={`flex shrink-0 flex-col gap-4 overflow-y-auto border-b border-stone-800 p-5 text-sm leading-6 lg:w-[var(--size,26rem)] lg:border-b-0 ${hidden ? "lg:hidden" : ""}`}
      >
        <nav aria-label="Steps" className="flex flex-wrap items-center gap-1.5">
          {steps.map((s) => (
            <button
              key={s.number}
              type="button"
              onClick={() => go(s.number)}
              disabled={s.number > reach}
              aria-current={s.number === n ? "step" : undefined}
              aria-label={`Step ${s.number}: ${s.title}${done.has(s.number) ? " (done)" : s.number > reach ? " (locked)" : ""}`}
              className={`flex size-8 items-center justify-center rounded-full border font-mono text-sm focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 ${s.number === n ? "border-sprout bg-sprout text-ink" : done.has(s.number) ? "border-sprout text-sprout" : "border-stone-600 text-stone-300 hover:border-stone-400"}`}
            >
              {done.has(s.number) && s.number !== n ? "✓" : s.number}
            </button>
          ))}
          <span className="ml-auto text-xs text-stone-400" data-testid="progress-source">
            {progress.source === "account"
              ? "Progress saved to your account"
              : progress.source === "local"
                ? "Progress saved in this browser"
                : ""}
          </span>
          <span className="hidden lg:inline">
            <CollapseButton label="lesson" onClick={() => setHidden(true)} />
          </span>
        </nav>
        {progress.error && (
          <p role="alert" className="text-sm text-signal">
            {progress.error}
          </p>
        )}

        {n === 1 && <div data-testid="lesson-intro">{intro}</div>}

        <article aria-labelledby={headingId} data-testid="step">
          <h2 id={headingId} className="text-lg font-semibold">
            Step {n}: {step.title}
          </h2>
          {step.body}
        </article>

        <div className="flex flex-col gap-3 rounded-md border border-stone-800 p-3 text-sm">
          {step.hint !== undefined &&
            (shown[n] ? (
              <div data-testid="hint" className="rounded-md bg-sprout/10 px-3 text-signal">
                {step.hint}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShown((s) => ({ ...s, [n]: "hint" }))}
                className={button}
              >
                Show a hint
              </button>
            ))}
          {(shown[n] || step.hint === undefined) && (
            <button
              type="button"
              onClick={() => {
                load(solution, "Replace your work with the finished solution?");
                setShown((s) => ({ ...s, [n]: "solution" }));
              }}
              className={button}
            >
              Load the solution
            </button>
          )}
          <button
            type="button"
            onClick={() => load(start, "Start over? Your work on this lesson will be replaced.")}
            className="self-start text-stone-400 underline-offset-2 hover:text-stone-200 hover:underline"
          >
            Load the starting project
          </button>
        </div>

        {step.checks && (
          <CheckPanel
            key={`${lessonId}:${n}:${loaded.version}`}
            checks={step.checks}
            current={() => current.current?.()}
            done={done.has(n)}
            last={last}
            onPass={() => progress.update(lessonId, { current: n, done: [n] })}
          />
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={n === 1}
            onClick={() => go(n - 1)}
            className={`${button} disabled:opacity-40`}
          >
            Back
          </button>
          {!last ? (
            <button
              type="button"
              disabled={locked}
              title={locked ? "Pass Check my work to unlock the next step" : undefined}
              onClick={() => go(n + 1, n)}
              className={`${primary} disabled:opacity-50`}
            >
              Next
            </button>
          ) : (
            !step.checks && (
              <button
                type="button"
                disabled={done.has(n)}
                onClick={() => go(n, n)}
                className={`${primary} disabled:opacity-60`}
              >
                {done.has(n) ? "Step done" : "Finish lesson"}
              </button>
            )
          )}
          <span className="ml-auto text-xs text-stone-400">
            Step {n} of {steps.length}
          </span>
        </div>

        {last && (
          <>
            {finished && (
              <p role="status" className="rounded-md bg-sprout/10 p-3 text-signal">
                Lesson complete.{" "}
                {nextLessonHref ? (
                  <Link href={nextLessonHref} className="underline">
                    Go to the next lesson
                  </Link>
                ) : (
                  <Link href={courseHref} className="underline">
                    Back to the course
                  </Link>
                )}
              </p>
            )}
            <Quiz
              questions={quiz}
              best={saved?.quiz && { right: saved.quiz.right, total: saved.quiz.total }}
              onScore={(score, answers) =>
                progress.update(lessonId, { quiz: { ...score, answers } })
              }
            />
          </>
        )}
      </section>
      <Splitter
        target={panel}
        storageKey="iotsprout:size:lesson"
        label="Resize the lesson panel"
        min={280}
        rest={480}
        className={hidden ? "hidden" : "hidden lg:block"}
        onCollapse={() => setHidden(true)}
      />

      <div className="flex min-h-[70vh] min-w-0 flex-1 flex-col lg:min-h-0">
        <LessonWorkbench
          key={loaded.version}
          lessonId={lessonId}
          initial={loaded.project ?? start}
          current={onCurrent}
        />
      </div>
    </div>
  );
}

const button =
  "self-start rounded-md border border-stone-600 px-3 py-1 font-medium text-stone-100 hover:border-stone-400 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none";
const primary =
  "rounded-md bg-sprout px-3 py-1 font-medium text-ink hover:bg-sprout-deep focus-visible:ring-2 focus-visible:ring-signal focus-visible:outline-none";

/** The last step the learner may open: up to and including the first step whose checks have not passed. */
export function reachable(steps: Pick<PlayerStep, "number" | "checks">[], done: Set<number>) {
  const blocked = steps.find((s) => s.checks && !done.has(s.number));
  return blocked ? blocked.number : steps.length;
}
