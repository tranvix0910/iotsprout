"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/components/api";
import { button, fmtDate } from "@/components/ui";
import { STATE_LABEL, type AssignmentState } from "./status";

export interface DashboardAssignment {
  id: string;
  title: string;
  className: string;
  kind: "lesson" | "project";
  lessonId: string | null;
  dueAt: string | null;
  state: AssignmentState;
  projectId: string | null;
}

const tone: Record<AssignmentState, string> = {
  "not-started": "bg-stone-800",
  "in-progress": "bg-stone-800",
  overdue: "bg-red-400/20 text-red-300",
  submitted: "bg-sprout/20 text-sprout",
  late: "bg-signal/20 text-signal",
};

/** The learner's assignments: open a lesson, start or continue a project, hand it in. */
export function LearnerAssignments({ items }: { items: DashboardAssignment[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; error?: boolean }>();

  const start = async (a: DashboardAssignment) => {
    const r = await call<{ projectId: string }>(`/api/assignments/${a.id}/start`, {
      method: "POST",
    });
    if (!r.ok) return setMsg({ text: r.error, error: true });
    router.push(`/playground?project=${r.data.projectId}`);
  };

  const submit = async (a: DashboardAssignment) => {
    const r = await call<{ late: boolean }>(`/api/assignments/${a.id}/submit`, {
      method: "POST",
      body: { projectId: a.projectId },
    });
    if (!r.ok) return setMsg({ text: r.error, error: true });
    setMsg({ text: r.data.late ? `Handed in "${a.title}" (late).` : `Handed in "${a.title}".` });
    router.refresh();
  };

  if (!items.length) return <p className="text-stone-400">No assignments yet.</p>;
  return (
    <div className="flex flex-col gap-3">
      {msg && (
        <p
          role={msg.error ? "alert" : "status"}
          className={msg.error ? "text-red-400" : "text-stone-300"}
        >
          {msg.text}
        </p>
      )}
      <ul className="flex flex-col divide-y divide-stone-800" data-testid="assignments">
        {items.map((a) => (
          <li
            key={a.id}
            className="flex flex-wrap items-center gap-3 py-2"
            data-assignment={a.title}
          >
            <span className="flex flex-col">
              <span className="font-medium">{a.title}</span>
              <span className="text-xs text-stone-400">
                {a.className} · {a.dueAt ? `due ${fmtDate(a.dueAt)}` : "no due date"}
              </span>
            </span>
            <span className={`rounded px-1.5 text-xs ${tone[a.state]}`} data-testid="state">
              {STATE_LABEL[a.state]}
            </span>
            <span className="ml-auto flex gap-2">
              {a.kind === "lesson" && a.lessonId && (
                <Link href={`/courses/${a.lessonId}`} className={button}>
                  Open lesson
                </Link>
              )}
              {a.kind === "project" &&
                (a.projectId ? (
                  <>
                    <Link href={`/playground?project=${a.projectId}`} className={button}>
                      Open project
                    </Link>
                    <button type="button" className={button} onClick={() => void submit(a)}>
                      {a.state === "submitted" || a.state === "late" ? "Hand in again" : "Hand in"}
                    </button>
                  </>
                ) : (
                  <button type="button" className={button} onClick={() => void start(a)}>
                    Start
                  </button>
                ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
