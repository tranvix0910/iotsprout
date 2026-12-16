"use client";
import type { QuizQuestion } from "@iotsprout/content";
import { useEffect, useId, useState } from "react";

/**
 * The lesson's quiz: pick an answer to see whether it is right and why. Once every question
 * is answered, signed-in learners' answers are stored (and scored on the server) for their
 * teacher; signed out nothing is kept.
 */
export function Quiz({ questions, lessonId }: { questions: QuizQuestion[]; lessonId: string }) {
  const id = useId();
  const [picked, setPicked] = useState<(number | undefined)[]>([]);
  const complete = questions.length > 0 && questions.every((_, i) => picked[i] !== undefined);
  const key = complete ? picked.join(",") : "";
  useEffect(() => {
    if (!key) return;
    void fetch("/api/quiz", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lessonId, answers: key.split(",").map(Number) }),
    })
      .then((r) => r.body?.cancel())
      .catch(() => undefined);
  }, [key, lessonId]);
  const right = questions.filter((q, i) => picked[i] === q.answer).length;
  const answered = picked.filter((p) => p !== undefined).length;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4" data-testid="quiz">
      <h3 id={id} className="text-lg font-semibold">
        Quiz
      </h3>
      {questions.map((q, i) => {
        const choice = picked[i];
        return (
          <fieldset key={i} className="flex flex-col gap-2">
            <legend className="mb-2 font-medium text-stone-100">
              {i + 1}. {q.question}
            </legend>
            {q.options.map((o, j) => (
              <label
                key={j}
                className={`flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm ${choice === j ? (j === q.answer ? "border-sprout bg-sprout/10" : "border-red-400/70 bg-red-400/10") : "border-stone-700 hover:border-stone-500"}`}
              >
                <input
                  type="radio"
                  name={`${id}-q${i}`}
                  checked={choice === j}
                  onChange={() =>
                    setPicked((p) => Object.assign([...p], { [i]: j }) as (number | undefined)[])
                  }
                  className="mt-0.5 accent-sprout"
                />
                {o}
              </label>
            ))}
            {choice !== undefined && (
              <p role="status" className="text-sm">
                <span className={choice === q.answer ? "text-sprout" : "text-red-400"}>
                  {choice === q.answer ? "Right." : "Not quite."}
                </span>{" "}
                <span className="text-stone-300">{q.explanation}</span>
              </p>
            )}
          </fieldset>
        );
      })}
      {answered === questions.length && (
        <p className="text-sm text-stone-300" data-testid="quiz-score">
          {right} of {questions.length} right.
        </p>
      )}
    </section>
  );
}
