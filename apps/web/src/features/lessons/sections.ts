import { LEVELS, ROBOT_COURSES } from "../robot/site";
import { catalog, type CourseEntry } from "./catalog";

export interface CourseSection {
  id: string;
  title: string;
  text: string;
  courses: CourseEntry[];
}

/** The catalog in learning order: the circuit and IoT courses, then robotics level by level. */
export function courseSections(courses = catalog()): CourseSection[] {
  const robot = (c: CourseEntry) => ROBOT_COURSES.findIndex((r) => r.slug === c.course.slug);
  return [
    {
      id: "start",
      title: "Circuits and IoT",
      text: "New here? Start with Arduino Basics. It needs no experience and no hardware.",
      courses: courses.filter((c) => robot(c) < 0),
    },
    ...LEVELS.map((l) => ({
      id: l.level,
      title: `Robotics: ${l.title.toLowerCase()}`,
      text: l.text,
      courses: courses
        .filter((c) => robot(c) >= 0 && c.course.level === l.level)
        .sort((a, b) => robot(a) - robot(b)),
    })),
  ];
}
