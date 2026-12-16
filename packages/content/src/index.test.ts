import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COURSES_DIR, codeHash, loadLesson, parseLessonMarkdown, QuizQuestion } from "./index";

const front = `---
title: T
slug: t
order: 1
summary: S
durationMinutes: 5
level: beginner
parts: [led]
goals: [g]
---
`;
const quiz = `## Quiz

\`\`\`yaml
- question: Q
  options: [a, b]
  answer: 1
  explanation: E
\`\`\`
`;

describe("parseLessonMarkdown", () => {
  it("splits intro, steps and quiz", () => {
    const r = parseLessonMarkdown("x.md", `${front}Intro\n\n## Step 1: One\n\nBody\n\n${quiz}`);
    expect(r.intro).toBe("Intro");
    expect(r.steps).toEqual([{ number: 1, title: "One", body: "Body" }]);
    expect(r.quiz[0]!.answer).toBe(1);
  });

  it("rejects an answer index outside the options", () => {
    const bad = quiz.replace("answer: 1", "answer: 2");
    expect(() => parseLessonMarkdown("x.md", `${front}## Step 1: A\n\nB\n\n${bad}`)).toThrow(
      /answer/,
    );
  });

  it("rejects steps out of order, unknown sections and unknown parts", () => {
    expect(() => parseLessonMarkdown("x.md", `${front}## Step 2: A\n\nB\n\n${quiz}`)).toThrow(
      "should be Step 1",
    );
    expect(() => parseLessonMarkdown("x.md", `${front}## Notes\n\nB\n\n${quiz}`)).toThrow(
      'unexpected section "## Notes"',
    );
    expect(() =>
      parseLessonMarkdown("x.md", `${front.replace("[led]", "[laser]")}## Step 1: A\n\n${quiz}`),
    ).toThrow("unknown part type");
  });

  it("requires frontmatter and a quiz", () => {
    expect(() => parseLessonMarkdown("x.md", "## Step 1: A\n")).toThrow("frontmatter");
    expect(() => parseLessonMarkdown("x.md", `${front}## Step 1: A\n\nB\n`)).toThrow("Quiz");
  });
});

it("codeHash matches sha256 of the UTF-8 code", () => {
  expect(codeHash("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
});

describe("quiz questions", () => {
  const q = { question: "Q", options: ["a", "b", "c"], explanation: "E" };
  it("accept one right option or several", () => {
    expect(QuizQuestion.safeParse({ ...q, answer: 2 }).success).toBe(true);
    expect(QuizQuestion.safeParse({ ...q, answer: [0, 2] }).success).toBe(true);
  });
  it("reject options that do not exist, repeats and an empty list", () => {
    for (const answer of [3, [0, 3], [1, 1], []])
      expect(QuizQuestion.safeParse({ ...q, answer }).success, JSON.stringify(answer)).toBe(false);
  });
});

describe("lesson embeds", () => {
  /** A copy of the Blink lesson whose lesson.md gets `extra` appended to step 1. */
  function blinkWith(extra: string) {
    const dir = join(mkdtempSync(join(tmpdir(), "lesson-")), "01-blink");
    cpSync(join(COURSES_DIR, "arduino-basics/01-blink"), dir, { recursive: true });
    const md = join(dir, "lesson.md");
    const text = readFileSync(md, "utf8").replace("## Step 2:", `${extra}\n\n## Step 2:`);
    writeFileSync(md, text);
    return dir;
  }

  it("resolves the simulator and image the Blink lesson embeds", () => {
    const l = loadLesson(join(COURSES_DIR, "arduino-basics/01-blink"));
    expect(Object.keys(l.embeds.simulators)).toEqual(["solution"]);
    expect(l.embeds.simulators.solution!.hex).toBe(l.built.solution!.hex);
    expect(l.embeds.images["images/blink-wiring.svg"]).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  it("rejects embeds that point outside the lesson or at nothing", () => {
    for (const [extra, message] of [
      ["```simulator\nnope\n```", 'simulator "nope"'],
      ["![x](https://example.com/a.png)", "must be images/"],
      ["![x](images/../../secret.svg)", "must be images/"],
      ["![x](images/missing.svg)", "does not exist"],
    ])
      expect(() => loadLesson(blinkWith(extra!)), extra).toThrow(message);
  });
});
