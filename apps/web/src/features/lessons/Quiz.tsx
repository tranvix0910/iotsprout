"use client";
import type { QuizQuestion } from "@iotsprout/content";
import { useId, useState } from "react";
import type { QuizScore } from "./progress";
import { isMultiple, isRight, rightOptions, scoreQuiz } from "./quizScore";

/**
 * The lesson's quiz. Single choice: pick an option to see whether it is right and why.
 * Multiple choice: tick every right option, then press "Check answer". Once every question
 * is answered, `onScore` receives the score and the answers, to be stored with progress.
 */
export function Quiz({
  questions,
  best,
  onScore,
}: {
  questions: QuizQuestion[];
  /** Best score stored so far. */
  best?: QuizScore;
  onScore?(score: QuizScore, answers: number[][]): void;
}) {
  const id = useId();
  // Ticked options per question, and which questions have been answered.
  const [picked, setPicked] = useState<number[][]>(() => questions.map(() => []));
  const [answered, setAnswered] = useState<boolean[]>(() => questions.map(() => false));
  const score = scoreQuiz(questions, picked);
  const all = answered.every(Boolean);

  const answer = (i: number, options: number[]) => {
    const nextPicked = Object.assign([...picked], { [i]: options });
    const nextAnswered = Object.assign([...answered], { [i]: true });
    setPicked(nextPicked);
    setAnswered(nextAnswered);
    if (nextAnswered.every(Boolean)) onScore?.(scoreQuiz(questions, nextPicked), nextPicked);
  };

  return (
    <section aria-labelledby={id} className="flex flex-col gap-4" data-testid="quiz">
      <h3 id={id} className="text-lg font-semibold">
        Quiz
      </h3>
      {questions.map((q, i) => {
        const multi = isMultiple(q);
        const choice = picked[i]!;
        const done = answered[i]!;
        const right = isRight(q, choice);
        return (
          <fieldset key={i} className="flex flex-col gap-2">
            <legend className="mb-2 font-medium text-stone-100">
              {i + 1}. {q.question}
              {multi && <span className="ml-1 text-sm text-stone-400">(pick all that apply)</span>}
            </legend>
            {q.options.map((o, j) => {
              const on = choice.includes(j);
              const tone =
                done && on
                  ? rightOptions(q).includes(j)
                    ? "border-sprout bg-sprout/10"
                    : "border-red-400/70 bg-red-400/10"
                  : on
                    ? "border-stone-400"
                    : "border-stone-700 hover:border-stone-500";
              return (
                <label
                  key={j}
                  className={`flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm ${tone}`}
                >
                  <input
                    type={multi ? "checkbox" : "radio"}
                    name={`${id}-q${i}`}
                    checked={on}
                    onChange={() => {
                      if (!multi) return answer(i, [j]);
                      setPicked((p) =>
                        Object.assign([...p], {
                          [i]: on ? choice.filter((c) => c !== j) : [...choice, j],
                        }),
                      );
                      setAnswered((a) => Object.assign([...a], { [i]: false }));
                    }}
                    className="mt-0.5 accent-sprout"
                  />
                  {o}
                </label>
              );
            })}
            {multi && !done && (
              <button
                type="button"
                disabled={choice.length === 0}
                onClick={() => answer(i, choice)}
                className="self-start rounded-md border border-stone-600 px-3 py-1 text-sm font-medium text-stone-100 hover:border-stone-400 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none disabled:opacity-40"
              >
                Check answer
              </button>
            )}
            {done && (
              <p role="status" className="text-sm">
                <span className={right ? "text-sprout" : "text-red-400"}>
                  {right
                    ? "Right."
                    : multi
                      ? "Not quite: pick exactly the right ones."
                      : "Not quite."}
                </span>{" "}
                <span className="text-stone-300">{q.explanation}</span>
              </p>
            )}
          </fieldset>
        );
      })}
      {all && (
        <p className="text-sm text-stone-300" data-testid="quiz-score">
          {score.right} of {score.total} right.
        </p>
      )}
      {best && (
        <p className="text-sm text-stone-400" data-testid="quiz-best">
          Best score saved: {best.right} of {best.total}.
        </p>
      )}
    </section>
  );
}
