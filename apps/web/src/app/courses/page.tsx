import type { Metadata } from "next";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { catalog } from "@/features/lessons/catalog";
import { CourseList } from "@/features/lessons/CourseProgress";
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
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
        <h1 className="text-3xl font-bold">Courses</h1>
        <CourseList courses={catalog().map(summarize)} />
      </main>
      <SiteFooter />
    </>
  );
}
