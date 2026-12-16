import { PARTS } from "@iotsprout/circuit";
import { and, desc, eq, ilike, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { projects, users } from "@/db/schema";
import { likeEscape } from "../admin/repo";
import { EXAMPLES } from "../examples/examples";
import type { CourseEntry } from "../lessons/catalog";

export type ResultKind = "course" | "lesson" | "part" | "example" | "project";

export interface SearchResult {
  kind: ResultKind;
  title: string;
  summary: string;
  href: string;
}

interface Doc extends SearchResult {
  /** Searched with less weight than the title. */
  text: string;
}

export const KIND_LABEL: Record<ResultKind, string> = {
  course: "Course",
  lesson: "Lesson",
  part: "Part",
  example: "Example",
  project: "Project",
};

const GROUP_WORDS: Record<string, string> = {
  output: "output light",
  input: "input switch control",
  sensors: "sensor measure",
  displays: "display screen",
  motors: "motor move",
  communication: "communication",
  power: "power",
  boards: "board microcontroller",
};

/** Everything searchable that ships with the site: courses, lessons, parts and examples. */
export function buildIndex(courses: CourseEntry[]): Doc[] {
  const docs: Doc[] = [];
  const partLessons = new Map<string, { title: string; href: string }>();
  for (const c of courses) {
    const href = `/courses/${c.course.slug}`;
    docs.push({
      kind: "course",
      title: c.course.title,
      summary: c.course.summary,
      href,
      text: c.course.level,
    });
    for (const l of c.lessons) {
      const m = l.lesson.meta;
      const lhref = `${href}/${l.slug}`;
      for (const t of m.parts)
        if (!partLessons.has(t)) partLessons.set(t, { title: m.title, href: lhref });
      docs.push({
        kind: "lesson",
        title: m.title,
        summary: m.summary,
        href: lhref,
        text: [
          c.course.title,
          ...m.goals,
          ...l.steps.map((s) => s.title),
          ...m.parts.map((t) => PARTS[t]?.label ?? t),
        ].join(" "),
      });
    }
  }
  for (const p of Object.values(PARTS)) {
    const lesson = partLessons.get(p.type);
    docs.push({
      kind: "part",
      title: p.label,
      summary: lesson
        ? `Used in the lesson "${lesson.title}".`
        : `In the playground's ${p.group} parts.`,
      href: lesson?.href ?? "/playground",
      text: `${p.type.replace(/-/g, " ")} ${GROUP_WORDS[p.group] ?? p.group}`,
    });
  }
  for (const e of EXAMPLES)
    docs.push({
      kind: "example",
      title: e.title,
      summary: e.summary,
      href: `/playground?example=${e.id}`,
      text: e.project.parts.map((p) => PARTS[p.type]?.label ?? p.type).join(" "),
    });
  return docs;
}

/** Lowercase words; "16x2" and "ws2812" stay whole. */
export const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/** Each query word must start a word of the document (so "led" matches "LED" and "LEDs", not "needled"). */
function score(doc: Doc, q: string[], phrase: string): number {
  const title = words(doc.title);
  const rest = [...words(doc.summary), ...words(doc.text)];
  let total = 0;
  for (const w of q) {
    const inTitle = title.some((t) => t === w) ? 6 : title.some((t) => t.startsWith(w)) ? 4 : 0;
    const inRest = rest.some((t) => t === w) ? 2 : rest.some((t) => t.startsWith(w)) ? 1 : 0;
    if (!inTitle && !inRest) return 0;
    total += inTitle + inRest;
  }
  if (doc.title.toLowerCase().includes(phrase)) total += 5;
  if (doc.title.toLowerCase() === phrase) total += 5;
  return total;
}

const KIND_ORDER: ResultKind[] = ["lesson", "course", "example", "part", "project"];

export function searchIndex(index: Doc[], query: string, limit = 20): SearchResult[] {
  const q = words(query).slice(0, 8);
  if (!q.length) return [];
  const phrase = q.join(" ");
  return index
    .map((d) => ({ d, s: score(d, q, phrase) }))
    .filter((x) => x.s > 0)
    .sort(
      (a, b) =>
        b.s - a.s ||
        KIND_ORDER.indexOf(a.d.kind) - KIND_ORDER.indexOf(b.d.kind) ||
        a.d.title.localeCompare(b.d.title),
    )
    .slice(0, limit)
    .map(({ d }) => ({ kind: d.kind, title: d.title, summary: d.summary, href: d.href }));
}

/**
 * Public projects of users who are not suspended, whose name contains every query word.
 * Private projects can never match: is_public is in the WHERE clause.
 */
export async function searchPublicProjects(
  db: Db,
  query: string,
  limit = 10,
): Promise<SearchResult[]> {
  const q = words(query).slice(0, 8);
  if (!q.length) return [];
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      owner: users.name,
      handle: users.handle,
      profilePublic: users.profilePublic,
    })
    .from(projects)
    .innerJoin(users, eq(users.id, projects.ownerId))
    .where(
      and(
        eq(projects.isPublic, true),
        isNull(users.suspendedAt),
        ...q.map((w) => ilike(projects.name, `%${likeEscape(w)}%`)),
      ),
    )
    .orderBy(desc(projects.updatedAt))
    .limit(limit);
  return rows.map((r) => ({
    kind: "project",
    title: r.name,
    // Only a public profile's handle is shown; otherwise the owner stays anonymous.
    summary: r.profilePublic && r.handle ? `Shared by @${r.handle}` : "A shared project",
    href: `/playground?project=${r.id}`,
  }));
}
