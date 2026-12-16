import { describe, expect, it } from "vitest";
import {
  continueTarget,
  coursePercent,
  loadLocal,
  bestScore,
  mergeEntry,
  PROGRESS_KEY,
  saveLocal,
  type LessonRef,
} from "./progress";

const memory = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

const lessons: LessonRef[] = [
  { id: "c/one", slug: "one", steps: 3 },
  { id: "c/two", slug: "two", steps: 2 },
  { id: "c/three", slug: "three", steps: 5 },
];

describe("local progress", () => {
  it("round-trips and drops corrupt or invalid data", () => {
    const s = memory();
    saveLocal(s, { "c/one": { steps: [1, 2], current: 3, updatedAt: 5 } });
    expect(loadLocal(s)).toEqual({ "c/one": { steps: [1, 2], current: 3, updatedAt: 5 } });
    s.setItem(PROGRESS_KEY, "{oops");
    expect(loadLocal(s)).toEqual({});
    expect(s.m.has(PROGRESS_KEY)).toBe(false);
    s.setItem(PROGRESS_KEY, JSON.stringify({ "not an id": { steps: [], current: 1 } }));
    expect(loadLocal(s)).toEqual({});
  });

  it("reports when the browser refuses to store", () => {
    const s = {
      ...memory(),
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(saveLocal(s, { "c/one": { steps: [1], current: 1, updatedAt: 0 } })).toBe(false);
  });
});

describe("merging", () => {
  it("unions finished steps and keeps the newer current step", () => {
    expect(
      mergeEntry(
        { steps: [1, 3], current: 3, updatedAt: 10 },
        { steps: [2, 1], current: 2, updatedAt: 5 },
      ),
    ).toEqual({ steps: [1, 2, 3], current: 3, updatedAt: 10 });
  });

  it("keeps the best quiz score, even from the older entry", () => {
    const good = { right: 3, total: 3 };
    const bad = { right: 1, total: 3 };
    expect(bestScore(good, bad)).toBe(good);
    expect(bestScore(bad, good)).toBe(good);
    expect(bestScore(undefined, bad)).toBe(bad);
    expect(
      mergeEntry(
        { steps: [], current: 1, updatedAt: 1, quiz: good },
        { steps: [], current: 1, updatedAt: 2, quiz: bad },
      ).quiz,
    ).toBe(good);
    expect(mergeEntry(undefined, { steps: [], current: 1, updatedAt: 1 })).not.toHaveProperty(
      "quiz.right",
    );
  });

  it("stores a quiz score locally and rejects an impossible one", () => {
    const s = memory();
    const entry = { steps: [], current: 1, updatedAt: 1, quiz: { right: 2, total: 3 } };
    saveLocal(s, { "c/one": entry });
    expect(loadLocal(s)).toEqual({ "c/one": entry });
    saveLocal(s, { "c/one": { ...entry, quiz: { right: 4, total: 3 } } });
    expect(loadLocal(s)).toEqual({});
  });
});

describe("course progress", () => {
  it("counts finished steps across the course, ignoring steps that no longer exist", () => {
    expect(coursePercent(lessons, {})).toBe(0);
    expect(
      coursePercent(lessons, {
        "c/one": { steps: [1, 2, 3, 9], current: 3, updatedAt: 1 },
        "c/two": { steps: [1], current: 2, updatedAt: 2 },
      }),
    ).toBe(40);
  });

  it("continues where the learner left off, then at the next unfinished lesson", () => {
    expect(continueTarget(lessons, {})).toBeUndefined();
    expect(
      continueTarget(lessons, {
        "c/one": { steps: [1], current: 2, updatedAt: 1 },
        "c/three": { steps: [], current: 4, updatedAt: 9 },
      }),
    ).toEqual({ slug: "three", step: 4 });
    expect(
      continueTarget(lessons, {
        "c/one": { steps: [1, 2, 3], current: 3, updatedAt: 3 },
        "c/two": { steps: [1], current: 2, updatedAt: 1 },
      }),
    ).toEqual({ slug: "two", step: 2 });
    const all = Object.fromEntries(
      lessons.map((l) => [l.id, { steps: [1, 2, 3, 4, 5], current: 1, updatedAt: 1 }]),
    );
    expect(continueTarget(lessons, all)).toBeUndefined();
  });
});
