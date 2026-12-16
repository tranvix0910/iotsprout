import { z } from "zod";

/** Progress in one lesson: the steps marked done and the step the learner is on. */
export interface LessonProgress {
  steps: number[];
  current: number;
  /**
   * Best quiz result so far. `answers` (the options picked) is kept only in this browser,
   * so the server can score them when the progress moves into an account.
   */
  quiz?: QuizScore & { answers?: number[][] };
  /** ms since epoch; decides which lesson "Continue" opens. */
  updatedAt: number;
}
/** Keyed by lesson id, "<course>/<lesson>". */
export type ProgressMap = Record<string, LessonProgress>;

/** Right answers out of all questions in the lesson's quiz. */
export interface QuizScore {
  right: number;
  total: number;
}

export const LessonId = z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/, "not a lesson id");

const Answers = z.array(z.array(z.number().int().min(0).max(20)).max(20)).max(100);
const Score = z
  .object({
    right: z.number().int().min(0).max(100),
    total: z.number().int().min(1).max(100),
    answers: Answers.optional(),
  })
  .refine((q) => q.right <= q.total);
const Entry = z.object({
  steps: z.array(z.number().int().min(1).max(100)).max(100),
  current: z.number().int().min(1).max(100),
  quiz: Score.optional(),
  updatedAt: z.number().nonnegative().default(0),
});
const Stored = z.record(LessonId, Entry);

/** Body of PUT /api/progress. */
export const ProgressBody = z.strictObject({
  lessonId: LessonId,
  steps: Entry.shape.steps,
  current: Entry.shape.current,
  /** The options picked for each quiz question; the server scores them. */
  answers: Answers.optional(),
});

export const PROGRESS_KEY = "iotsprout:progress:v1";
type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Progress kept in this browser (signed out, or a save the server refused). */
export function loadLocal(storage: KV): ProgressMap {
  try {
    const r = Stored.safeParse(JSON.parse(storage.getItem(PROGRESS_KEY) ?? "{}"));
    if (r.success) return r.data;
  } catch {
    // corrupt JSON: start over below
  }
  storage.removeItem(PROGRESS_KEY);
  return {};
}

export function saveLocal(storage: KV, map: ProgressMap): boolean {
  try {
    if (Object.keys(map).length) storage.setItem(PROGRESS_KEY, JSON.stringify(map));
    else storage.removeItem(PROGRESS_KEY);
    return true;
  } catch {
    return false;
  }
}

const sorted = (xs: Iterable<number>) => [...new Set(xs)].sort((a, b) => a - b);

/** The better of two quiz results (a later, worse attempt does not erase a good one). */
export const bestScore = <T extends QuizScore>(a: T | undefined, b: T | undefined) =>
  !a ? b : !b ? a : b.right / b.total > a.right / a.total ? b : a;

/** Union of the finished steps and the best quiz; the newer entry decides the current step. */
export function mergeEntry(a: LessonProgress | undefined, b: LessonProgress): LessonProgress {
  if (!a) return { ...b, steps: sorted(b.steps) };
  const newer = b.updatedAt >= a.updatedAt ? b : a;
  const quiz = bestScore(a.quiz, b.quiz);
  return {
    steps: sorted([...a.steps, ...b.steps]),
    current: newer.current,
    updatedAt: newer.updatedAt,
    ...(quiz ? { quiz } : {}),
  };
}

export function mergeMaps(a: ProgressMap, b: ProgressMap): ProgressMap {
  const out = { ...a };
  for (const [id, e] of Object.entries(b)) out[id] = mergeEntry(out[id], e);
  return out;
}

export interface LessonRef {
  id: string;
  slug: string;
  steps: number;
}

export const isComplete = (l: LessonRef, map: ProgressMap) =>
  (map[l.id]?.steps.filter((s) => s <= l.steps).length ?? 0) >= l.steps;

/** Finished steps as a share of all steps in the course, 0 to 100. */
export function coursePercent(lessons: LessonRef[], map: ProgressMap): number {
  const total = lessons.reduce((n, l) => n + l.steps, 0);
  const done = lessons.reduce(
    (n, l) => n + (map[l.id]?.steps.filter((s) => s <= l.steps).length ?? 0),
    0,
  );
  return total ? Math.round((done / total) * 100) : 0;
}

/**
 * Where "Continue" goes: the step the learner was last on, or the next unfinished lesson once
 * that one is done. Undefined before any progress and once the whole course is done.
 */
export function continueTarget(
  lessons: LessonRef[],
  map: ProgressMap,
): { slug: string; step: number } | undefined {
  let last: number | undefined;
  lessons.forEach((l, i) => {
    const e = map[l.id];
    if (e && (last === undefined || e.updatedAt > map[lessons[last]!.id]!.updatedAt)) last = i;
  });
  if (last === undefined) return undefined;
  const lesson = lessons[last]!;
  if (!isComplete(lesson, map))
    return { slug: lesson.slug, step: Math.min(map[lesson.id]!.current, lesson.steps) };
  const next = [...lessons.slice(last + 1), ...lessons.slice(0, last)].find(
    (l) => !isComplete(l, map),
  );
  return next && { slug: next.slug, step: Math.min(map[next.id]?.current ?? 1, next.steps) };
}
