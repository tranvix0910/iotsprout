import type { CourseEntry } from "@/features/lessons/catalog";
import { roboticsPaths } from "@/features/robot/site";

/** Every public page worth indexing: home, playground, courses, lessons, robotics and legal pages. */
export function sitePaths(courses: CourseEntry[], legal: readonly string[]): string[] {
  return [
    "/",
    "/playground",
    "/courses",
    ...courses.flatMap((c) => [
      `/courses/${c.course.slug}`,
      ...c.lessons.map((l) => `/courses/${c.course.slug}/${l.slug}`),
    ]),
    ...roboticsPaths(),
    ...legal.map((slug) => `/legal/${slug}`),
  ];
}
