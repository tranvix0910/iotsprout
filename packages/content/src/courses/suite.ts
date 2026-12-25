import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { checkCircuit, needsWorld, type Checkpoints, type Project } from "@iotsprout/circuit";
import { boardState, grade as gradeCircuit, type GradeResult } from "@iotsprout/grader";
import { prepareWorld, worldSandbox } from "@iotsprout/grader/world";
import { AvrRunner, loadHex } from "@iotsprout/sim-core";
import { describe, expect, it } from "vitest";
import { courseSlugs, lessonDiagrams, loadCourse, type Lesson } from "../index";

await prepareWorld();
/** Grades like grade.worker: robot lessons in their 3D sandbox. */
const grade = (project: Project, hex: string, cp: Checkpoints) =>
  gradeCircuit(project, hex, cp, needsWorld(cp) ? { sandbox: worldSandbox } : {});

const failed = (r: GradeResult) => r.results.filter((x) => !x.passed);
const show = (r: GradeResult) => failed(r).map((x) => `${x.description}: ${x.reason}`);

/**
 * checkCircuit warnings with every pin the sketch uses as an output driven HIGH, the worst
 * case for LEDs without resistors and shorts. Output pins are taken from a 1 s run.
 */
function warnings(project: Project, hex: string) {
  const runner = new AvrRunner(loadHex(hex));
  runner.runFor(1000);
  const outputs = Object.fromEntries(Object.keys(boardState(runner).outputs).map((p) => [p, true]));
  return checkCircuit(project, { outputs }).map((w) => w.code);
}

function hexOf(lesson: Lesson, key: string) {
  const built = lesson.built[key];
  if (!built) throw new Error(`${lesson.dir}/${key}.hex is missing. Run scripts/build-content.mjs`);
  return built.hex;
}

/** Rules a step checks must all be in the lesson's final checkpoints, or be about wiring. */
const labels = (cp: Checkpoints) => cp.rules.map((r) => r.label);

/** A `switch (state)` or PID gains (KP, K_D, ANGLE_KP…) in a sketch. */
const FEEDBACK_OR_STATES = /switch \(state\)|\bK_?[PID]\b|_K[PID]\b/;

/**
 * The course tests of one test file. Every lesson is graded by exactly one of the part files in
 * this folder, so Vitest runs them on all cores and CI shards them over several runners. The
 * parts are counted from the folder: to split further, copy a part file to the next number.
 */
export function courseTests(testFile: string) {
  const parts = readdirSync(import.meta.dirname)
    .filter((f) => f.endsWith(".test.ts"))
    .sort();
  const part = parts.indexOf(basename(testFile));
  // Sorted, because CI shards run on different machines and must agree on the order.
  const slugs = courseSlugs().sort();
  const dirs = slugs.flatMap((slug) => loadCourse(slug).lessons.map((lesson) => lesson.dir));
  const inPart = (dir: string) => dirs.indexOf(dir) % parts.length === part;

  for (const slug of slugs) {
    const { course, lessons } = loadCourse(slug);
    const mine = lessons.filter((lesson) => inPart(lesson.dir));
    if (mine.length === 0) continue;

    // Each lesson test runs firmware in the simulator for a few simulated seconds: about 1 s
    // locally, but over 5 s on a busy CI runner. Robot lessons run up to 30 s of physics in
    // lockstep, and graded world runs (the micromouse maze) take over 30 s on shared CI runners.
    describe(`course ${slug}`, { timeout: 120_000 }, () => {
      if (inPart(lessons[0]!.dir))
        it("lists every lesson folder exactly once", () => {
          const dirs = readdirSync(join(lessons[0]!.dir, ".."), { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .map((d) => d.name);
          expect([...course.lessons].sort()).toEqual(dirs.sort());
        });

      for (const lesson of mine) {
        const name = lesson.meta.slug;
        describe(name, () => {
          it("has step bodies with a Hint and a quiz with a valid answer", () => {
            for (const step of lesson.steps)
              expect(step.body, `Step ${step.number}`).toMatch(/\*\*Hint:?\*\*/);
            expect(lesson.quiz.length).toBeGreaterThanOrEqual(3);
            for (const q of lesson.quiz)
              for (const a of [q.answer].flat()) expect(q.options[a]).toBeDefined();
          });

          it("lists the parts its solution uses", () => {
            const used = new Set(
              lesson.solution.parts.map((p) => p.type).filter((t) => t !== lesson.solution.board),
            );
            expect([...used].sort()).toEqual([...lesson.meta.parts].sort());
          });

          it("has precompiled firmware that matches the code", () => {
            for (const [key, built] of Object.entries(lesson.built)) {
              expect(built, `${key}.hex`).toBeDefined();
              expect(built!.fresh, `${key}.hex is stale. Run scripts/build-content.mjs`).toBe(true);
            }
          });

          it("solution has no circuit warnings", () => {
            expect(checkCircuit(lesson.solution)).toEqual([]);
            expect(warnings(lesson.solution, hexOf(lesson, "solution"))).toEqual([]);
          });

          it("solution passes its checkpoints", () => {
            const r = grade(lesson.solution, hexOf(lesson, "solution"), lesson.checkpoints);
            expect(show(r)).toEqual([]);
          });

          it("solution passes every step check", () => {
            for (const step of lesson.steps) {
              if (!step.checkpoints) continue;
              const r = grade(lesson.solution, hexOf(lesson, "solution"), step.checkpoints);
              expect(show(r), `Step ${step.number}`).toEqual([]);
            }
          });

          it("start project fails with reasons", () => {
            const r = grade(lesson.start, hexOf(lesson, "start"), lesson.checkpoints);
            expect(r.passed).toBe(false);
            for (const x of failed(r)) expect(x.reason.length).toBeGreaterThan(10);
          });

          it("has at least one wrong variant", () => {
            expect(Object.values(lesson.variants).some((v) => v.expect === "fail")).toBe(true);
          });

          for (const [vname, v] of Object.entries(lesson.variants)) {
            it(`variant ${vname} ${v.expect === "pass" ? "passes" : "fails as described"}`, () => {
              const r = grade(v.project, hexOf(lesson, `variants/${vname}`), lesson.checkpoints);
              expect(warnings(v.project, hexOf(lesson, `variants/${vname}`)).sort()).toEqual(
                [...v.warnings].sort(),
              );
              if (v.expect === "pass") {
                expect(show(r)).toEqual([]);
                return;
              }
              expect(r.passed).toBe(false);
              const failing = failed(r).map((x) => x.description);
              for (const label of v.failing) expect(failing).toContain(label);
              const reasons = failed(r)
                .map((x) => x.reason)
                .join("\n");
              for (const text of v.reasonIncludes) expect(reasons).toContain(text);
            });
          }

          // A robot lesson whose solution runs a state machine or a feedback loop draws it.
          if ("robot" in lesson.solution && FEEDBACK_OR_STATES.test(lesson.solution.code))
            it("draws its state machine or control loop as a block diagram", () => {
              const md = readFileSync(join(lesson.dir, "lesson.md"), "utf8");
              expect(lessonDiagrams(md).length).toBeGreaterThan(0);
            });

          it("names a step file only for steps that exist", () => {
            const dir = join(lesson.dir, "steps");
            const files = existsSync(dir) ? readdirSync(dir) : [];
            expect(files.length).toBe(lesson.steps.filter((s) => s.checkpoints).length);
            for (const s of lesson.steps)
              for (const label of s.checkpoints ? labels(s.checkpoints) : [])
                expect(label, `Step ${s.number} rule needs a label`).toBeTruthy();
          });
        });
      }
    });
  }

  // With a compiler running (COMPILER_URL=http://127.0.0.1:8010), also compile every solution
  // from source and grade that firmware, so the stored .hex cannot hide a toolchain change.
  const COMPILER_URL = process.env.COMPILER_URL;
  describe.runIf(COMPILER_URL)("solutions compiled by the live compiler", () => {
    for (const slug of slugs)
      for (const lesson of loadCourse(slug).lessons.filter((lesson) => inPart(lesson.dir)))
        it(`${slug}/${lesson.meta.slug} compiles and passes`, async () => {
          const res = await fetch(`${COMPILER_URL}/compile`, {
            method: "POST",
            // A fresh connection: after a long grade the server has closed the kept-alive one.
            headers: { "content-type": "application/json", connection: "close" },
            body: JSON.stringify({
              code: lesson.solution.code,
              board:
                lesson.solution.board === "arduino-mega" ? "arduino:avr:mega" : "arduino:avr:uno",
            }),
          });
          const out = (await res.json()) as { ok: boolean; hex: string; log: string };
          expect(out.ok, out.log).toBe(true);
          expect(show(grade(lesson.solution, out.hex, lesson.checkpoints))).toEqual([]);
        }, 120_000);
  });
}
