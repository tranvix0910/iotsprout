"use client";
import Link from "next/link";
import { CertificatePanel } from "../certificates/CertificatePanel";
import { continueTarget, coursePercent, isComplete, type LessonRef } from "./progress";
import { useProgress } from "./useProgress";

export interface CourseSummary {
  slug: string;
  title: string;
  summary: string;
  level: string;
  durationMinutes: number;
  lessons: LessonRef[];
}

const lessonHref = (course: string, slug: string, step?: number) =>
  `/courses/${course}/${slug}${step && step > 1 ? `?step=${step}` : ""}`;

function Bar({ percent, label }: { percent: number; label: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-stone-400">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 w-32 overflow-hidden rounded-full bg-stone-800"
      >
        <div className="h-full bg-sprout" style={{ width: `${percent}%` }} />
      </div>
      <span data-testid="course-percent">{percent}% complete</span>
    </div>
  );
}

/** The course list on /courses, with each course's progress. */
export function CourseList({ courses }: { courses: CourseSummary[] }) {
  const { map, source } = useProgress();
  return (
    <ul className="flex flex-col gap-4">
      {courses.map((c) => (
        <li key={c.slug} className="rounded-lg border border-stone-800 p-5">
          <h2 className="text-xl font-semibold">
            <Link href={`/courses/${c.slug}`} className="hover:text-sprout">
              {c.title}
            </Link>
          </h2>
          <p className="mt-1 text-sm text-stone-400">
            <span className="capitalize">{c.level}</span> · {c.lessons.length} lessons · about{" "}
            {Math.round(c.durationMinutes / 60)} hours
          </p>
          <p className="mt-3 text-stone-300">{c.summary}</p>
          {source !== "loading" && (
            <div className="mt-3">
              <Bar percent={coursePercent(c.lessons, map)} label={`${c.title} progress`} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Lessons of one course with what is done, the course percent and "Continue". */
export function CourseLessons({
  course,
  lessons,
}: {
  course: CourseSummary;
  lessons: (LessonRef & { title: string; summary: string; durationMinutes: number })[];
}) {
  const { map, source } = useProgress();
  const next = continueTarget(lessons, map);
  const percent = coursePercent(lessons, map);
  const first = lessons[0]!;
  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        {source === "loading" ? (
          <span className="h-9" />
        ) : next ? (
          <Link
            href={lessonHref(course.slug, next.slug, next.step)}
            className={primary}
            data-testid="continue"
          >
            Continue: {lessons.find((l) => l.slug === next.slug)?.title}
            {next.step > 1 ? `, step ${next.step}` : ""}
          </Link>
        ) : percent === 100 ? (
          <span className="text-signal">You finished this course.</span>
        ) : (
          <Link href={lessonHref(course.slug, first.slug)} className={primary}>
            Start the course
          </Link>
        )}
        {source !== "loading" && <Bar percent={percent} label="Course progress" />}
        {source === "local" && percent > 0 && (
          <span className="text-sm text-stone-400">
            Saved in this browser.{" "}
            <Link href="/signin" className="underline">
              Sign in
            </Link>{" "}
            to keep it in your account.
          </span>
        )}
      </div>
      {percent === 100 && source !== "loading" && (
        <CertificatePanel course={course.slug} source={source} />
      )}
      <ol className="flex flex-col divide-y divide-stone-800" data-testid="lesson-list">
        {lessons.map((l, i) => {
          const done = isComplete(l, map);
          const started = !done && !!map[l.id];
          return (
            <li key={l.id} className="flex items-start gap-4 py-4">
              <span
                aria-hidden
                className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border font-mono text-sm ${done ? "border-sprout bg-sprout text-ink" : started ? "border-sprout text-sprout" : "border-stone-600 text-stone-400"}`}
              >
                {done ? "✓" : i + 1}
              </span>
              <div className="flex flex-col gap-1">
                <Link
                  href={lessonHref(course.slug, l.slug)}
                  className="font-semibold hover:text-sprout"
                >
                  {l.title}
                </Link>
                <p className="text-sm text-stone-300">{l.summary}</p>
                <p className="text-xs text-stone-400">
                  {l.steps} steps · {l.durationMinutes} min
                  {done ? " · Done" : started ? " · In progress" : ""}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

const primary =
  "rounded-md bg-sprout px-4 py-2 font-medium text-ink hover:bg-sprout-deep focus-visible:ring-2 focus-visible:ring-signal focus-visible:outline-none";
