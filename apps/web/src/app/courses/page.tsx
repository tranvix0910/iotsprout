import type { Metadata } from "next";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { CourseList } from "@/features/lessons/CourseProgress";
import { courseSections } from "@/features/lessons/sections";
import { summarize } from "@/features/lessons/summary";

export const metadata: Metadata = {
  title: "Courses",
  description: "Step-by-step IoT courses: wire a circuit, write the code, run it in the browser.",
  alternates: { canonical: "/courses" },
};

export default function CoursesPage() {
  return (
    <>
      <SiteHeader title="Courses" />
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-6 py-10">
        <div className="flex flex-col gap-4">
          <h1 className="text-3xl font-bold">Courses</h1>
          <nav aria-label="Course groups" className="flex flex-wrap gap-2 text-sm">
            {courseSections().map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="rounded-full border border-stone-700 px-3 py-1 text-stone-300 hover:border-sprout hover:text-stone-100"
              >
                {s.title}
              </a>
            ))}
          </nav>
        </div>
        {courseSections().map((s) => (
          <section key={s.id} aria-labelledby={s.id} className="flex flex-col gap-5">
            <div>
              <h2 id={s.id} className="text-2xl font-semibold">
                {s.title}
              </h2>
              <p className="mt-2 max-w-3xl text-stone-300">{s.text}</p>
            </div>
            <CourseList courses={s.courses.map(summarize)} />
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
