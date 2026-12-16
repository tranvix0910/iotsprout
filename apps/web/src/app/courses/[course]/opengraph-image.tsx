import { findCourse } from "@/features/lessons/catalog";
import { OG_SIZE, ogImage } from "@/features/site/ogImage";

export const alt = "An IoTSprout course";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image(props: { params: Promise<{ course: string }> }) {
  const c = findCourse((await props.params).course);
  return ogImage({
    kicker: c ? `${c.lessons.length} lessons · ${c.course.level}` : "IoTSprout course",
    title: c?.course.title ?? "Learn IoT step by step",
  });
}
