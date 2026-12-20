import { Worker } from "node:worker_threads";
import { boardOf, type BoardId, type Checkpoints, type Project } from "@iotsprout/circuit";
import type { GradeResult } from "@iotsprout/grader";
import { GradeTimeout, type Ctx } from "./handlers";
import { OFFICIAL } from "./official";

/** Wall-clock cap of one grading: runs take 7–13 s for 20–40 simulated s, so 2x that plus slack. */
export const GRADE_LIMIT_MS = (runMs: number) => 15_000 + runMs;

/** How the server compiles, grades and looks up the official arenas (no session here). */
export const serverRunner: Pick<Ctx, "compile" | "grade" | "official"> = {
  compile,
  grade(project, hex, cp) {
    return gradeOnThread(project, hex, cp, GRADE_LIMIT_MS(cp.runMs));
  },
  official(id) {
    const o = OFFICIAL[id];
    return { project: o.project(), checkpoints: o.checkpoints, score: o.score };
  },
};

async function compile(code: string, board: string) {
  const url = process.env.COMPILER_URL;
  if (!url) return { ok: false as const, message: "the compiler is not configured (COMPILER_URL)" };
  try {
    const res = await fetch(new URL("/compile", url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, board: boardOf(board as BoardId)!.fqbn }),
      signal: AbortSignal.timeout(100_000),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => undefined)) as
      { ok?: boolean; hex?: string; errors?: { message: string; severity?: string }[] } | undefined;
    if (body?.ok && body.hex) return { ok: true as const, hex: body.hex };
    const first = body?.errors?.find((e) => e.severity !== "warning")?.message;
    return { ok: false as const, message: first ?? `the compiler answered HTTP ${res.status}` };
  } catch {
    return { ok: false as const, message: "could not reach the compiler" };
  }
}

/**
 * Grades on a worker thread (grade.thread.ts) so the request thread stays free, and terminates
 * it after `limitMs` of wall time. `entry` is for tests.
 */
export function gradeOnThread(
  project: Project,
  hex: string,
  cp: Checkpoints,
  limitMs: number,
  entry?: URL,
): Promise<GradeResult> {
  const workerData = { project, hex, cp };
  // The literal URL inside `new Worker` is what makes the bundler build grade.thread.ts.
  const worker = entry
    ? new Worker(entry, { workerData })
    : new Worker(new URL("./grade.thread.ts", import.meta.url), { workerData });
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<GradeResult>((resolve, reject) => {
    timer = setTimeout(() => reject(new GradeTimeout(`grading took over ${limitMs} ms`)), limitMs);
    worker.once(
      "message",
      (m: { ok: true; result: GradeResult } | { ok: false; message: string }) =>
        m.ok ? resolve(m.result) : reject(new Error(m.message)),
    );
    worker.once("error", reject);
    worker.once("exit", (code) => reject(new Error(`the grader thread exited (${code})`)));
  }).finally(() => {
    clearTimeout(timer);
    void worker.terminate();
  });
}
