import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { AccountsOff, Page } from "@/components/ui";
import { AdminNav } from "@/features/admin/AdminNav";
import { dropOffStep, learningStats, perCourse } from "@/features/admin/stats";
import { lessonTitles } from "@/features/lessons/catalog";
import { ADMIN } from "@/features/platform/http";
import { requirePageUser } from "@/features/platform/pageGuard";

export const metadata: Metadata = { title: "Admin: statistics", robots: { index: false } };

export default function AdminPage() {
  return (
    <>
      <SiteHeader title="Admin" />
      <Page title="Learning statistics" wide>
        <AdminNav />
        <Suspense fallback={<p className="text-stone-400">Loading…</p>}>
          <Stats />
        </Suspense>
      </Page>
    </>
  );
}

const th = "border-b border-stone-700 px-2 py-1 text-left font-medium text-stone-300";
const td = "border-b border-stone-800 px-2 py-1";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

async function Stats() {
  const a = await requirePageUser("/admin", ADMIN);
  if ("off" in a) return <AccountsOff />;
  const s = await learningStats(a.db);
  const titles = lessonTitles();
  return (
    <div className="flex flex-col gap-8 text-sm" data-testid="stats">
      <p className="text-stone-400">
        Aggregates only. Weeks start on Monday (UTC). {s.totalUsers} accounts in total.
      </p>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Sign-ups and weekly active learners</h2>
        <table className="w-full max-w-lg">
          <thead>
            <tr>
              <th className={th}>Week of</th>
              <th className={th}>Sign-ups</th>
              <th className={th}>Active learners</th>
            </tr>
          </thead>
          <tbody>
            {s.weekly.map((w) => (
              <tr key={w.weekOf}>
                <td className={td}>{w.weekOf}</td>
                <td className={td}>{w.signUps}</td>
                <td className={td}>{w.activeLearners}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Completions per course</h2>
        <table className="w-full max-w-lg">
          <thead>
            <tr>
              <th className={th}>Course</th>
              <th className={th}>Lessons started</th>
              <th className={th}>Lessons completed</th>
            </tr>
          </thead>
          <tbody>
            {perCourse(s.lessons).map((c) => (
              <tr key={c.course}>
                <td className={td}>{c.course}</td>
                <td className={td}>{c.started}</td>
                <td className={td}>{c.completed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Lessons and drop-off</h2>
        <table className="w-full" data-testid="lesson-stats">
          <thead>
            <tr>
              <th className={th}>Lesson</th>
              <th className={th}>Started</th>
              <th className={th}>Completed</th>
              <th className={th}>Completion</th>
              <th className={th}>Most learners stopped at</th>
            </tr>
          </thead>
          <tbody>
            {s.lessons.map((l) => {
              const d = dropOffStep(l);
              return (
                <tr key={l.lessonId}>
                  <td className={td}>{titles.get(l.lessonId) ?? l.lessonId}</td>
                  <td className={td}>{l.started}</td>
                  <td className={td}>{l.completed}</td>
                  <td className={td}>{pct(l.completed, l.started)}</td>
                  <td className={td}>{d ? `Step ${d.step} (${d.learners})` : "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Checkpoint failure rates</h2>
        {s.checkpoints.length === 0 ? (
          <p className="text-stone-400">No checkpoint attempts yet.</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr>
                <th className={th}>Lesson</th>
                <th className={th}>Checkpoint</th>
                <th className={th}>Attempts</th>
                <th className={th}>Failed</th>
                <th className={th}>Failure rate</th>
              </tr>
            </thead>
            <tbody>
              {s.checkpoints.map((c) => (
                <tr key={`${c.lessonId}#${c.checkpointId}`}>
                  <td className={td}>{titles.get(c.lessonId) ?? c.lessonId}</td>
                  <td className={td}>{c.checkpointId}</td>
                  <td className={td}>{c.attempts}</td>
                  <td className={td}>{c.failed}</td>
                  <td className={td}>{pct(c.failed, c.attempts)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
