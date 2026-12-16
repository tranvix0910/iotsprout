import type { CourseEntry } from "./catalog";
import type { CourseSummary } from "./CourseProgress";

/** The plain data the client progress views need. */
export const summarize = (c: CourseEntry): CourseSummary => ({
  slug: c.course.slug,
  title: c.course.title,
  summary: c.course.summary,
  level: c.course.level,
  durationMinutes: c.durationMinutes,
  lessons: c.lessons.map((l) => ({ id: l.id, slug: l.slug, steps: l.steps.length })),
});
