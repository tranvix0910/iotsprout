"use client";
import { useEffect, useState } from "react";
import {
  loadLocal,
  mergeEntry,
  mergeMaps,
  saveLocal,
  type LessonProgress,
  type ProgressMap,
} from "./progress";

export type ProgressSource = "loading" | "local" | "account";

const storage = () => (typeof localStorage === "undefined" ? undefined : localStorage);

const put = (lessonId: string, e: LessonProgress) =>
  fetch("/api/progress", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      lessonId,
      steps: e.steps,
      current: e.current,
      ...(e.quiz?.answers ? { answers: e.quiz.answers } : {}),
    }),
  }).then(async (r) => {
    if (!r.ok) return undefined;
    const body = (await r.json()) as { progress: LessonProgress };
    return body.progress;
  });

/**
 * Lesson progress: in the account when signed in, otherwise in this browser. Progress made
 * while signed out moves into the account at the next sign-in.
 */
export function useProgress() {
  const [map, setMap] = useState<ProgressMap>({});
  const [source, setSource] = useState<ProgressSource>("loading");
  const [error, setError] = useState<string>();

  useEffect(() => {
    let live = true;
    const local = () => {
      const s = storage();
      if (live) {
        setMap(s ? loadLocal(s) : {});
        setSource("local");
      }
    };
    fetch("/api/progress", { cache: "no-store" })
      .then((r) => r.json() as Promise<{ signedIn: boolean; progress?: ProgressMap }>)
      .then(async (body) => {
        if (!live) return;
        if (!body.signedIn || !body.progress) return local();
        const s = storage();
        const pending = s ? loadLocal(s) : {};
        setMap(mergeMaps(body.progress, pending));
        setSource("account");
        const sent = await Promise.all(
          Object.entries(pending).map(([id, e]) => put(id, e).catch(() => undefined)),
        );
        if (s && sent.every(Boolean)) saveLocal(s, {});
      })
      .catch(local);
    return () => {
      live = false;
    };
  }, []);

  /**
   * Marks steps done and/or moves to a step, and records a quiz attempt (`quiz`, scored here
   * for the display and again by the server). Steps are only ever added.
   */
  const update = (
    lessonId: string,
    change: { done?: number[]; current?: number; quiz?: LessonProgress["quiz"] },
  ) => {
    if (source === "loading") return;
    const current = change.current ?? map[lessonId]?.current ?? 1;
    const next = mergeEntry(map[lessonId], {
      steps: change.done ?? [],
      current,
      updatedAt: Date.now(),
      ...(change.quiz ? { quiz: change.quiz } : {}),
    });
    // mergeEntry keeps the newer current step; this change is the newest.
    next.current = current;
    // The answers go to the server once; only the browser copy keeps them.
    const sending = change.quiz ? { ...next, quiz: change.quiz } : next;
    const all = { ...map, [lessonId]: next };
    setMap(all);
    const s = storage();
    const keepLocally = () => {
      if (s && !saveLocal(s, { ...loadLocal(s), [lessonId]: next }))
        setError("This browser could not save your progress.");
    };
    if (source === "local") return keepLocally();
    put(lessonId, sending)
      .then((saved) => {
        if (saved) {
          // The server's score is the one that counts.
          setMap((m) => ({ ...m, [lessonId]: { ...m[lessonId]!, quiz: saved.quiz } }));
          return setError(undefined);
        }
        keepLocally();
        setError("Your progress is kept in this browser and syncs next time you sign in.");
      })
      .catch(() => {
        keepLocally();
        setError("Offline: your progress is kept in this browser for now.");
      });
  };

  return { map, source, error, update };
}
