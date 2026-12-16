import { join } from "node:path";
import { courseSlugs, loadCourse, type Course, type Lesson } from "@iotsprout/content";
import { splitHint } from "./hint";

/** content/courses, read from the repo. `next build` and `next start` run in apps/web. */
export const CONTENT_ROOT = join(process.cwd(), "../../content/courses");

export interface LessonEntry {
  /** "<course>/<lesson>", the id progress is stored under. */
  id: string;
  slug: string;
  lesson: Lesson;
  /** Step bodies with the "**Hint:**" paragraph split off. */
  steps: { number: number; title: string; body: string; hint: string | undefined }[];
}

export interface CourseEntry {
  course: Course;
  lessons: LessonEntry[];
  durationMinutes: number;
}

/**
 * Every course, validated by @iotsprout/content. A broken file throws with its path, and the
 * pages call this while prerendering, so a broken lesson fails `next build`.
 */
export function loadCatalog(root = CONTENT_ROOT): CourseEntry[] {
  return courseSlugs(root)
    .sort()
    .map((slug) => {
      const { course, lessons } = loadCourse(slug, root);
      const entries = lessons.map((lesson) => ({
        id: `${slug}/${lesson.meta.slug}`,
        slug: lesson.meta.slug,
        lesson,
        steps: lesson.steps.map((s) => ({
          number: s.number,
          title: s.title,
          ...splitHint(s.body),
        })),
      }));
      return {
        course,
        lessons: entries,
        durationMinutes: lessons.reduce((n, l) => n + l.meta.durationMinutes, 0),
      };
    });
}

let cached: CourseEntry[] | undefined;
/** The catalog, read once per server process (content only changes with a deploy). */
export const catalog = () => (cached ??= loadCatalog());

export const findCourse = (slug: string) => catalog().find((c) => c.course.slug === slug);

/** Number of steps per lesson id, for checking progress the browser sends. */
export function stepCounts(courses = catalog()): Map<string, number> {
  return new Map(courses.flatMap((c) => c.lessons.map((l) => [l.id, l.steps.length] as const)));
}

/** Right answers per lesson id, for scoring quizzes on the server. */
export function quizKeys(courses = catalog()): Map<string, number[]> {
  return new Map(
    courses.flatMap((c) =>
      c.lessons
        .filter((l) => l.lesson.quiz.length)
        .map((l) => [l.id, l.lesson.quiz.map((q) => q.answer)] as const),
    ),
  );
}

/** Lesson titles per lesson id, in course order. */
export function lessonTitles(courses = catalog()): Map<string, string> {
  return new Map(
    courses.flatMap((c) => c.lessons.map((l) => [l.id, l.lesson.meta.title] as const)),
  );
}
