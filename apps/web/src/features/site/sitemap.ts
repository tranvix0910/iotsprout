import type { CourseEntry } from "@/features/lessons/catalog";

/** Every public page worth indexing: home, playground, courses, lessons and legal pages. */
export function sitePaths(courses: CourseEntry[], legal: readonly string[]): string[] {
  return [
    "/",
    "/playground",
    "/courses",
    ...courses.flatMap((c) => [
      `/courses/${c.course.slug}`,
      ...c.lessons.map((l) => `/courses/${c.course.slug}/${l.slug}`),
    ]),
    ...legal.map((slug) => `/legal/${slug}`),
  ];
}
