import { needsRun, type Checkpoints, type Project } from "@iotsprout/circuit";
import type { GradeResult } from "@iotsprout/grader";
import { compileSketch } from "../editor/compile";

export interface GradeRequest {
  project: Project;
  hex: string | undefined;
  checkpoints: Checkpoints;
}
export type GradeResponse = { ok: true; result: GradeResult } | { ok: false; message: string };

/** What "Check my work" shows. */
export type CheckOutcome =
  | {
      kind: "graded";
      passed: boolean;
      results: { label: string; passed: boolean; reason: string }[];
    }
  | { kind: "error"; message: string };

/** Longest a check may take; the traffic light simulates 9.5 s, which takes 2–4 s. */
export const GRADE_TIMEOUT_MS = 60_000;

export interface CheckDeps {
  compile: typeof compileSketch;
  grade(req: GradeRequest, signal?: AbortSignal): Promise<GradeResponse>;
}

/** Grades in a fresh worker, so a stuck sketch can always be stopped by ending it. */
export function gradeInWorker(req: GradeRequest, signal?: AbortSignal): Promise<GradeResponse> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./grade.worker.ts", import.meta.url), { type: "module" });
    const done = () => {
      clearTimeout(timer);
      worker.terminate();
      signal?.removeEventListener("abort", abort);
    };
    const abort = () => {
      done();
      reject(new DOMException("Stopped", "AbortError"));
    };
    const timer = setTimeout(() => {
      done();
      resolve({ ok: false, message: "The check took too long and was stopped." });
    }, GRADE_TIMEOUT_MS);
    signal?.addEventListener("abort", abort);
    worker.onmessage = (e: MessageEvent<GradeResponse>) => {
      done();
      resolve(e.data);
    };
    worker.onerror = (e) => {
      done();
      resolve({ ok: false, message: e.message || "The checker stopped unexpectedly." });
    };
    worker.postMessage(req);
  });
}

/**
 * Runs a step's checkpoints against the learner's project: compiles the sketch when a rule
 * needs it running (wiring checks need no compiler), then grades it in a worker.
 */
export async function checkWork(
  project: Project,
  checkpoints: Checkpoints,
  deps: CheckDeps = { compile: compileSketch, grade: gradeInWorker },
  signal?: AbortSignal,
): Promise<CheckOutcome> {
  let hex: string | undefined;
  if (needsRun(checkpoints)) {
    const compiled = await deps.compile(project.code, signal);
    if (!compiled.ok) {
      const n = compiled.errors.filter((e) => e.severity !== "warning").length;
      const why = compiled.message ?? (n ? `${n} compile ${n === 1 ? "error" : "errors"}` : "");
      return {
        kind: "error",
        message: `Your sketch does not compile${why ? ` (${why})` : ""}. Press Run to see the problems.`,
      };
    }
    hex = compiled.hex;
  }
  const res = await deps.grade({ project, hex, checkpoints }, signal);
  if (!res.ok) return { kind: "error", message: `The check could not run: ${res.message}` };
  return {
    kind: "graded",
    passed: res.result.passed,
    results: res.result.results.map((r) => ({
      label: r.description,
      passed: r.passed,
      reason: r.reason,
    })),
  };
}
