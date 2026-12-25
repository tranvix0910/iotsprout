"use client";
import Image from "next/image";
import Link from "next/link";
import { CourseLevel, PixelIcon } from "@/components/pixel";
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
        className="flex gap-0.5 border-2 border-stone-600 p-0.5"
      >
        {/* Ten blocks: the first lights up with any progress, the last only at 100%. */}
        {Array.from({ length: 10 }, (_, i) => (
          <span
            key={i}
            className={`size-2 ${percent >= (i + 1) * 10 || (i === 0 && percent > 0) ? "bg-sprout" : "bg-stone-800"}`}
          />
        ))}
      </div>
      <span data-testid="course-percent">{percent}% complete</span>
    </div>
  );
}

/** Course cards with a picture, the learner's progress and one button: start, continue or review. */
export function CourseList({ courses }: { courses: CourseSummary[] }) {
  const { map, source } = useProgress();
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {courses.map((c) => {
        const percent = source === "loading" ? 0 : coursePercent(c.lessons, map);
        const next = source === "loading" ? undefined : continueTarget(c.lessons, map);
        return (
          <li
            key={c.slug}
            className="flex flex-col overflow-hidden rounded-lg border border-stone-800"
          >
            {/* Decorative: the title below names the course. */}
            <Image
              src={`/pictures/courses/${c.slug}.webp`}
              alt=""
              width={640}
              height={360}
              unoptimized
              className="aspect-video w-full border-b border-stone-800 object-cover"
            />
            <div className="flex flex-1 flex-col gap-2 p-4">
              <h3 className="text-lg font-semibold">
                <Link href={`/courses/${c.slug}`} className="hover:text-sprout">
                  {c.title}
                </Link>
              </h3>
              <p className="text-sm text-stone-400">
                <CourseLevel level={c.level} /> · {c.lessons.length}{" "}
                {c.lessons.length === 1 ? "lesson" : "lessons"} · {duration(c.durationMinutes)}
              </p>
              <p className="line-clamp-3 text-sm text-stone-300">{c.summary}</p>
              <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
                <Link
                  href={
                    next
                      ? lessonHref(c.slug, next.slug, next.step)
                      : percent === 100
                        ? `/courses/${c.slug}`
                        : lessonHref(c.slug, c.lessons[0]!.slug)
                  }
                  className={`${primary} text-sm`}
                >
                  {next ? "Continue" : percent === 100 ? "Review" : "Start"}
                  <span className="sr-only"> {c.title}</span>
                </Link>
                {percent > 0 && <Bar percent={percent} label={`${c.title} progress`} />}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** "about 4 hours", or minutes for a course shorter than that rounds to. */
const duration = (minutes: number) => {
  const hours = Math.round(minutes / 60);
  return hours < 1
    ? `about ${minutes} minutes`
    : `about ${hours} ${hours === 1 ? "hour" : "hours"}`;
};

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
                className={`pixel-corners mt-0.5 flex size-8 shrink-0 items-center justify-center font-mono text-sm ${done ? "bg-sprout" : started ? "bg-amber-900 text-signal" : "bg-stone-800 text-stone-300"}`}
              >
                {done ? <PixelIcon name="check" /> : i + 1}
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

const primary = "pixel-button px-4 py-2 font-medium";
