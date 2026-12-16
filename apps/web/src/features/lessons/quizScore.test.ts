import { describe, expect, it } from "vitest";
import { isMultiple, isRight, scoreQuiz } from "./quizScore";

describe("quiz scoring", () => {
  const single = { answer: 1 };
  const multi = { answer: [0, 2] };

  it("single choice is right only with the right option", () => {
    expect(isMultiple(single)).toBe(false);
    expect(isRight(single, [1])).toBe(true);
    expect(isRight(single, [0])).toBe(false);
    expect(isRight(single, [])).toBe(false);
    expect(isRight(single, [1, 0])).toBe(false);
  });

  it("multiple choice needs exactly the right options, in any order", () => {
    expect(isMultiple(multi)).toBe(true);
    expect(isRight(multi, [2, 0])).toBe(true);
    expect(isRight(multi, [0])).toBe(false);
    expect(isRight(multi, [0, 1, 2])).toBe(false);
    expect(isRight(multi, [0, 2, 2])).toBe(true);
  });

  it("counts missing answers as wrong", () => {
    expect(scoreQuiz([single, multi, single], [[1], [0, 2]])).toEqual({ right: 2, total: 3 });
    expect(scoreQuiz([single], [])).toEqual({ right: 0, total: 1 });
  });
});
