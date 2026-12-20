import type { Project } from "@iotsprout/circuit";
import { grade } from "@iotsprout/grader";
import { loadCatalog } from "./catalog";
import { describe, expect, it, vi } from "vitest";
import { checkWork, type CheckDeps } from "./check";

const blink = loadCatalog().find((c) => c.course.slug === "arduino-basics")!.lessons[0]!;
const hexOf = (key: string) => blink.lesson.built[key]!.hex;

/** Grades in-process with firmware from the content, like the worker does. */
const deps = (hex: string | undefined): CheckDeps & { compile: ReturnType<typeof vi.fn> } => ({
  compile: vi.fn(async () =>
    hex
      ? { ok: true as const, hex, log: "", errors: [], cached: false }
      : {
          ok: false as const,
          log: "",
          errors: [{ file: "s.ino", line: 1, column: 1, severity: "error" as const, message: "x" }],
        },
  ),
  grade: async (req) => ({ ok: true, result: grade(req.project, req.hex, req.checkpoints) }),
});

// Grading simulates seconds of the board in-process, which is slow on CI runners.
describe("Check my work", { timeout: 30_000 }, () => {
  it("passes the solution and lists every check", async () => {
    const r = await checkWork(
      blink.lesson.solution,
      blink.lesson.checkpoints,
      deps(hexOf("solution")),
    );
    expect(r).toMatchObject({ kind: "graded", passed: true });
    if (r.kind !== "graded") throw new Error();
    expect(r.results.map((x) => x.label)).toContain("Pin 13 keeps blinking");
  });

  it("explains what failed for the start project", async () => {
    const r = await checkWork(blink.lesson.start, blink.lesson.checkpoints, deps(hexOf("start")));
    if (r.kind !== "graded") throw new Error();
    expect(r.passed).toBe(false);
    const failed = r.results.filter((x) => !x.passed);
    expect(failed.length).toBeGreaterThan(0);
    for (const f of failed) expect(f.reason).toMatch(/\w{4}/);
  });

  it("checks wiring-only steps without compiling", async () => {
    const d = deps(undefined);
    const r = await checkWork(blink.lesson.solution, blink.lesson.steps[0]!.checkpoints!, d);
    expect(r).toMatchObject({ kind: "graded", passed: true });
    expect(d.compile).not.toHaveBeenCalled();
  });

  it("reports a sketch that does not compile", async () => {
    const r = await checkWork(blink.lesson.solution, blink.lesson.checkpoints, deps(undefined));
    expect(r).toEqual({
      kind: "error",
      message: "Your sketch does not compile (1 compile error). Press Run to see the problems.",
    });
  });

  it("reports a checker failure", async () => {
    const project: Project = blink.lesson.solution;
    const r = await checkWork(project, blink.lesson.checkpoints, {
      ...deps(hexOf("solution")),
      grade: async () => ({ ok: false, message: "boom" }),
    });
    expect(r).toEqual({ kind: "error", message: "The check could not run: boom" });
  });
});
