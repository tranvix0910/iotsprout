export type ResultKind = "course" | "lesson" | "part" | "example" | "project";

export interface SearchResult {
  kind: ResultKind;
  title: string;
  summary: string;
  href: string;
}

export const KIND_LABEL: Record<ResultKind, string> = {
  course: "Course",
  lesson: "Lesson",
  part: "Part",
  example: "Example",
  project: "Project",
};
