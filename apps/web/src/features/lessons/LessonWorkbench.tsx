"use client";
import type { Project } from "@iotsprout/circuit";
import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { Workbench } from "../canvas/Playground";
import { createCanvasStore } from "../canvas/store";
import { clearDraft, loadDraft, saveDraft } from "../projects/draft";

const DRAFT_DELAY_MS = 400;
export const lessonDraftKey = (lessonId: string) => `iotsprout:draft:v1:lesson:${lessonId}`;
const storage = () => (typeof localStorage === "undefined" ? undefined : localStorage);

/** Forgets the learner's work on a lesson, before loading its start or solution. */
export function clearLessonDraft(lessonId: string) {
  const s = storage();
  if (s) clearDraft(s, lessonDraftKey(lessonId));
}

/**
 * The playground for a lesson. It opens the learner's work from this browser when there is
 * some, else `initial`, and keeps every change as a draft so moving between steps or reloading
 * never loses it. Remount it (change its key) to load a different project.
 */
export default function LessonWorkbench({
  lessonId,
  initial,
  current,
}: {
  lessonId: string;
  initial: Project;
  /** Receives a function returning the learner's project (circuit and code) right now. */
  current?(get: (() => Project) | undefined): void;
}) {
  const key = lessonDraftKey(lessonId);
  const [first] = useState(() => {
    const s = storage();
    return (s && loadDraft(s, key)?.project) ?? initial;
  });
  const [store] = useState(() => createCanvasStore(structuredClone(first)));
  const [code, setCode] = useState(first.code);
  const circuit = useStore(store, (s) => s.project);
  const [warning, setWarning] = useState<string>();

  useEffect(() => {
    if (!current) return;
    current(() => ({ ...store.getState().project, code }));
    return () => current(undefined);
  }, [current, store, code]);

  useEffect(() => {
    const s = storage();
    if (!s) return;
    const t = setTimeout(() => {
      const ok = saveDraft(s, key, { name: lessonId, project: { ...circuit, code } });
      setWarning(ok ? undefined : "This browser could not keep your work. Export it to be safe.");
    }, DRAFT_DELAY_MS);
    return () => clearTimeout(t);
  }, [circuit, code, key, lessonId]);

  return (
    <Workbench
      store={store}
      code={code}
      onCode={setCode}
      lockBoard
      info={warning && <span className="text-red-400">{warning}</span>}
    />
  );
}
