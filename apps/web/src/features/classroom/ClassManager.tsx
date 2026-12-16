"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/components/api";
import { button, fmtDate, input, primary } from "@/components/ui";
import { STATE_LABEL, type AssignmentState } from "./status";

export interface ManagedClass {
  id: string;
  name: string;
  joinCode: string;
  codeExpiresAt: string;
  archived: boolean;
  members: { id: string; name: string | null; email: string | null }[];
  assignments: { id: string; title: string; kind: "lesson" | "project"; dueAt: string | null }[];
}

export interface ResultsTable {
  lessons: { id: string; title: string; steps: number }[];
  learners: {
    id: string;
    name: string;
    lessons: Record<string, { steps: number; completed: boolean }>;
    quizzes: Record<string, { score: number; total: number }>;
    checkpoints: { key: string; passed: boolean; reason: string }[];
    assignments: Record<string, { state: AssignmentState; submissionId: string | null }>;
  }[];
}

const th = "border-b border-stone-700 px-2 py-1 text-left font-medium text-stone-300";
const td = "border-b border-stone-800 px-2 py-1 align-top";

/** The teacher's view of one class: code, members, assignments and results. */
export function ClassManager({
  c,
  results,
  lessons,
  origin,
}: {
  c: ManagedClass;
  results: ResultsTable;
  lessons: { id: string; title: string }[];
  origin: string;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ text: string; error?: boolean }>();
  const [name, setName] = useState(c.name);
  const [kind, setKind] = useState<"lesson" | "project">("lesson");
  const [lessonId, setLessonId] = useState(lessons[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [starter, setStarter] = useState<{ name: string; data: unknown }>();

  const run = async (
    url: string,
    init: { method: string; body?: unknown },
    done: string,
  ): Promise<boolean> => {
    const r = await call(url, init);
    if (!r.ok) {
      setMsg({ text: r.error, error: true });
      return false;
    }
    setMsg({ text: done });
    router.refresh();
    return true;
  };

  const patch = (body: object, done: string) =>
    run(`/api/classes/${c.id}`, { method: "PATCH", body }, done);

  const assign = async () => {
    const dueAt = due ? new Date(due).toISOString() : null;
    const body =
      kind === "lesson"
        ? { kind, lessonId, dueAt, ...(title.trim() ? { title: title.trim() } : {}) }
        : { kind, title: title.trim() || starter?.name || "", starter: starter?.data, dueAt };
    if (await run(`/api/classes/${c.id}/assignments`, { method: "POST", body }, "Assigned.")) {
      setTitle("");
      setDue("");
    }
  };

  const link = `${origin}/join?code=${c.joinCode}`;

  return (
    <div className="flex flex-col gap-8 text-sm">
      {msg && (
        <p
          role={msg.error ? "alert" : "status"}
          className={msg.error ? "text-red-400" : "text-stone-300"}
        >
          {msg.text}
        </p>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Join code</h2>
        {c.archived ? (
          <p className="text-stone-400">This class is archived; nobody can join it.</p>
        ) : (
          <>
            <p>
              <span className="font-mono text-2xl tracking-widest" data-testid="join-code">
                {c.joinCode}
              </span>{" "}
              <span className="text-stone-400">works until {fmtDate(c.codeExpiresAt)}</span>
            </p>
            <p className="text-stone-300">
              Link:{" "}
              <a href={link} className="text-sprout hover:underline" data-testid="join-link">
                {link}
              </a>
            </p>
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={button}
            onClick={() => void patch({ newCode: true }, "New join code made.")}
          >
            New code
          </button>
          <button
            type="button"
            className={button}
            onClick={() =>
              void patch(
                { archived: !c.archived },
                c.archived ? "Class restored." : "Class archived.",
              )
            }
          >
            {c.archived ? "Unarchive" : "Archive class"}
          </button>
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void patch({ name }, "Renamed.");
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="text-stone-300">Class name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              required
              className={`${input} w-64`}
            />
          </label>
          <button type="submit" className={button}>
            Rename
          </button>
        </form>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Members ({c.members.length})</h2>
        {c.members.length === 0 ? (
          <p className="text-stone-400">Nobody has joined yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-stone-800" data-testid="members">
            {c.members.map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-1">
                <span>{m.name ?? m.email}</span>
                <span className="text-stone-500">{m.name ? m.email : ""}</span>
                <button
                  type="button"
                  className={`${button} ml-auto`}
                  aria-label={`Remove ${m.name ?? m.email}`}
                  onClick={() => {
                    if (window.confirm(`Remove ${m.name ?? m.email} from the class?`))
                      void run(
                        `/api/classes/${c.id}/members/${encodeURIComponent(m.id)}`,
                        { method: "DELETE" },
                        "Removed.",
                      );
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Assignments</h2>
        {c.assignments.length > 0 && (
          <ul className="flex flex-col divide-y divide-stone-800">
            {c.assignments.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-1">
                <span className="font-medium">{a.title}</span>
                <span className="text-stone-400">
                  {a.kind} · {a.dueAt ? `due ${fmtDate(a.dueAt)}` : "no due date"}
                </span>
                <button
                  type="button"
                  className={`${button} ml-auto`}
                  aria-label={`Delete assignment ${a.title}`}
                  onClick={() => {
                    if (window.confirm(`Delete "${a.title}" and its submissions?`))
                      void run(`/api/assignments/${a.id}`, { method: "DELETE" }, "Deleted.");
                  }}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex flex-col gap-2 rounded-md border border-stone-800 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void assign();
          }}
        >
          <fieldset className="flex gap-4">
            <legend className="mb-1 text-stone-300">New assignment</legend>
            <label className="flex items-center gap-1">
              <input
                type="radio"
                name="kind"
                checked={kind === "lesson"}
                onChange={() => setKind("lesson")}
                className="accent-sprout"
              />
              A lesson
            </label>
            <label className="flex items-center gap-1">
              <input
                type="radio"
                name="kind"
                checked={kind === "project"}
                onChange={() => setKind("project")}
                className="accent-sprout"
              />
              A starting project
            </label>
          </fieldset>
          {kind === "lesson" ? (
            <label className="flex flex-col gap-1">
              <span className="text-stone-300">Lesson</span>
              <select
                value={lessonId}
                onChange={(e) => setLessonId(e.target.value)}
                className={input}
              >
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="flex flex-col gap-1">
              <span className="text-stone-300">Starting project (.sprout.json from Export)</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    setStarter({
                      name: f.name.replace(/\.sprout\.json$|\.json$/i, ""),
                      data: JSON.parse(await f.text()),
                    });
                  } catch {
                    setMsg({ text: "That file is not valid JSON.", error: true });
                  }
                }}
              />
            </label>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-stone-300">
              Title {kind === "lesson" ? "(optional)" : "(defaults to the file name)"}
            </span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={100}
              className={`${input} w-72`}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-stone-300">Due (optional, your local time)</span>
            <input
              type="datetime-local"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              className={`${input} w-60`}
            />
          </label>
          <div>
            <button type="submit" className={primary} disabled={kind === "project" && !starter}>
              Assign
            </button>
          </div>
        </form>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold">Results</h2>
          <a
            href={`/api/classes/${c.id}/results?format=csv`}
            className={`${button} ml-auto`}
            download
          >
            Download CSV
          </a>
        </div>
        {results.learners.length === 0 ? (
          <p className="text-stone-400">No learners yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full" data-testid="results">
              <thead>
                <tr>
                  <th className={th}>Learner</th>
                  {c.assignments.map((a) => (
                    <th key={a.id} className={th}>
                      {a.title}
                    </th>
                  ))}
                  {results.lessons.map((l) => (
                    <th key={l.id} className={th}>
                      {l.title}
                    </th>
                  ))}
                  <th className={th}>Checkpoints</th>
                </tr>
              </thead>
              <tbody>
                {results.learners.map((l) => (
                  <tr key={l.id} data-learner={l.name}>
                    <td className={td}>{l.name}</td>
                    {c.assignments.map((a) => {
                      const x = l.assignments[a.id];
                      return (
                        <td key={a.id} className={td}>
                          {x ? STATE_LABEL[x.state] : ""}
                          {x?.submissionId && (
                            <Link
                              href={`/teach/submissions/${x.submissionId}`}
                              className="block text-sprout hover:underline"
                            >
                              View
                            </Link>
                          )}
                        </td>
                      );
                    })}
                    {results.lessons.map((ls) => {
                      const p = l.lessons[ls.id];
                      const q = l.quizzes[ls.id];
                      return (
                        <td key={ls.id} className={td}>
                          {p ? `${p.steps}/${ls.steps} steps` : "–"}
                          {q && (
                            <span className="block text-stone-400">
                              quiz {q.score}/{q.total}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className={td}>
                      {l.checkpoints.length === 0
                        ? "–"
                        : l.checkpoints.map((cp) => (
                            <span key={cp.key} className="block">
                              {cp.key}:{" "}
                              {cp.passed ? "passed" : `failed${cp.reason ? ` (${cp.reason})` : ""}`}
                            </span>
                          ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
