import { findCourse } from "@/features/lessons/catalog";
import { OG_SIZE, ogImage } from "@/features/site/ogImage";

export const alt = "An IoTSprout lesson";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image(props: {
  params: Promise<{ course: string; lesson: string }>;
}) {
  const { course, lesson } = await props.params;
  const c = findCourse(course);
  const l = c?.lessons.find((x) => x.slug === lesson);
  return ogImage({
    kicker: c && l ? `${c.course.title} · Lesson ${l.lesson.meta.order}` : "IoTSprout lesson",
    title: l?.lesson.meta.title ?? "Learn IoT step by step",
  });
}
