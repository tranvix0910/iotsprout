import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CourseLevel } from "@/components/pixel";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { catalog, findCourse } from "@/features/lessons/catalog";
import { CourseLessons } from "@/features/lessons/CourseProgress";
import { summarize } from "@/features/lessons/summary";

export function generateStaticParams() {
  return catalog().map((c) => ({ course: c.course.slug }));
}

export async function generateMetadata(props: PageProps<"/courses/[course]">): Promise<Metadata> {
  const c = findCourse((await props.params).course);
  return c
    ? {
        title: c.course.title,
        description: c.course.summary,
        alternates: { canonical: `/courses/${c.course.slug}` },
      }
    : {};
}

export default function CoursePage(props: PageProps<"/courses/[course]">) {
  // Params are read inside Suspense so every course link shares one prefetched shell.
  return (
    <Suspense fallback={<SiteHeader />}>
      <CourseView params={props.params} />
    </Suspense>
  );
}

async function CourseView({ params }: { params: PageProps<"/courses/[course]">["params"] }) {
  const entry = findCourse((await params).course);
  if (!entry) notFound();
  const { course } = entry;
  return (
    <>
      <SiteHeader title={course.title} />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
        <nav aria-label="Breadcrumb" className="text-sm text-stone-400">
          <Link href="/courses" className="hover:text-stone-200">
            Courses
          </Link>
        </nav>
        <h1 className="text-3xl font-bold">{course.title}</h1>
        <p className="text-sm text-stone-400">
          <CourseLevel level={course.level} /> · {entry.lessons.length} lessons · about{" "}
          {Math.round(entry.durationMinutes / 60)} hours
        </p>
        <p className="text-lg text-stone-300">{course.summary}</p>
        <CourseLessons
          course={summarize(entry)}
          lessons={entry.lessons.map((l) => ({
            id: l.id,
            slug: l.slug,
            steps: l.steps.length,
            title: l.lesson.meta.title,
            summary: l.lesson.meta.summary,
            durationMinutes: l.lesson.meta.durationMinutes,
          }))}
        />
      </main>
      <SiteFooter />
    </>
  );
}
