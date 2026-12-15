import { describe, expect, it } from "vitest";
import { codeHash, parseLessonMarkdown } from "./index";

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
