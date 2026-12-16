import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { partDef } from "@iotsprout/circuit";
import { SiteHeader } from "@/components/SiteHeader";
import { catalog, findCourse } from "@/features/lessons/catalog";
import { LessonPlayer } from "@/features/lessons/LessonPlayer";
import { Markdown } from "@/features/lessons/Markdown";

export function generateStaticParams() {
  return catalog().flatMap((c) =>
    c.lessons.map((l) => ({ course: c.course.slug, lesson: l.slug })),
  );
}

async function find(params: PageProps<"/courses/[course]/[lesson]">["params"]) {
  const { course, lesson } = await params;
  const c = findCourse(course);
  const i = c?.lessons.findIndex((l) => l.slug === lesson) ?? -1;
  return c && i >= 0 ? { c, i, entry: c.lessons[i]! } : undefined;
}

export async function generateMetadata(
  props: PageProps<"/courses/[course]/[lesson]">,
): Promise<Metadata> {
  const f = await find(props.params);
  return f
    ? {
        title: f.entry.lesson.meta.title,
        description: f.entry.lesson.meta.summary,
        alternates: { canonical: `/courses/${f.c.course.slug}/${f.entry.slug}` },
      }
    : {};
}

export default function LessonPage(props: PageProps<"/courses/[course]/[lesson]">) {
  // Params are read inside Suspense so every lesson link shares one prefetched shell.
  return (
    <div className="flex h-dvh flex-col">
      <Suspense fallback={<SiteHeader />}>
        <Lesson params={props.params} />
      </Suspense>
    </div>
  );
}

async function Lesson({ params }: { params: PageProps<"/courses/[course]/[lesson]">["params"] }) {
  const f = await find(params);
  if (!f) notFound();
  const { c, i, entry } = f;
  const { meta } = entry.lesson;
  const courseHref = `/courses/${c.course.slug}`;
  const next = c.lessons[i + 1];
  const { embeds } = entry.lesson;

  const intro = (
    <>
      <p className="text-sm text-stone-400">
        <Link href={courseHref} className="hover:text-stone-200">
          {c.course.title}
        </Link>{" "}
        · Lesson {meta.order} of {c.lessons.length} · {meta.durationMinutes} min
      </p>
      <h1 className="mt-1 text-2xl font-bold">{meta.title}</h1>
      <Markdown embeds={embeds}>{entry.lesson.intro}</Markdown>
      <h2 className="mt-4 font-semibold text-stone-100">You will</h2>
      <ul className="my-2 list-disc space-y-1 pl-6 text-stone-300">
        {meta.goals.map((g) => (
          <li key={g}>{g}</li>
        ))}
      </ul>
      <h2 className="mt-4 font-semibold text-stone-100">Parts</h2>
      <p className="text-stone-300" data-testid="part-list">
        Arduino Uno, {meta.parts.map((p) => partDef(p).label).join(", ")}
      </p>
    </>
  );

  return (
    <>
      <SiteHeader title={`${c.course.title}: ${meta.title}`} />
      <Suspense
        fallback={
          <div className="max-w-xl p-5">
            {intro}
            <p className="mt-4 text-stone-400">Loading the lesson…</p>
          </div>
        }
      >
        <LessonPlayer
          lessonId={entry.id}
          courseHref={courseHref}
          nextLessonHref={next && `${courseHref}/${next.slug}`}
          intro={intro}
          steps={entry.steps.map((s, k) => ({
            number: s.number,
            title: s.title,
            body: <Markdown embeds={embeds}>{s.body}</Markdown>,
            hint: s.hint === undefined ? undefined : <Markdown embeds={embeds}>{s.hint}</Markdown>,
            // The last step runs the lesson's checkpoints; others only their own step file.
            checks:
              k === entry.steps.length - 1
                ? entry.lesson.checkpoints
                : entry.lesson.steps[k]!.checkpoints,
          }))}
          quiz={entry.lesson.quiz}
          start={entry.lesson.start}
          solution={entry.lesson.solution}
        />
      </Suspense>
    </>
  );
}
