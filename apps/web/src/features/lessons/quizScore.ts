import type { QuizQuestion } from "@iotsprout/content";
import type { QuizScore } from "./progress";

/** The right options of a question, sorted: one for single choice, several for multiple. */
export const rightOptions = (q: Pick<QuizQuestion, "answer">) =>
  [q.answer].flat().sort((a, b) => a - b);

export const isMultiple = (q: Pick<QuizQuestion, "answer">) => Array.isArray(q.answer);

/** Whether the picked options are exactly the right ones. */
export function isRight(q: Pick<QuizQuestion, "answer">, picked: readonly number[]): boolean {
  const want = rightOptions(q);
  const got = [...new Set(picked)].sort((a, b) => a - b);
  return want.length === got.length && want.every((w, i) => w === got[i]);
}

/** Scores every question; a missing or partly right answer counts as wrong. */
export function scoreQuiz(
  questions: Pick<QuizQuestion, "answer">[],
  answers: readonly (readonly number[])[],
): QuizScore {
  return {
    right: questions.filter((q, i) => isRight(q, answers[i] ?? [])).length,
    total: questions.length,
  };
}
