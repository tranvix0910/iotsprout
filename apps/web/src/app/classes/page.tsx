import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { AccountsOff, Page } from "@/components/ui";
import { JoinForm } from "@/features/classroom/JoinForm";
import { LearnerAssignments } from "@/features/classroom/LearnerAssignments";
import { myAssignments, myClasses } from "@/features/classroom/repo";
import { requirePageUser } from "@/features/platform/pageGuard";

export const metadata: Metadata = { title: "My classes", robots: { index: false } };

export default function ClassesPage() {
  return (
    <>
      <SiteHeader title="My classes" />
      <Page title="My classes">
        <Suspense fallback={<p className="text-stone-400">Loading…</p>}>
          <Classes />
        </Suspense>
      </Page>
    </>
  );
}

async function Classes() {
  const a = await requirePageUser("/classes");
  if ("off" in a) return <AccountsOff />;
  const [classes, assignments] = await Promise.all([
    myClasses(a.db, a.user.id),
    myAssignments(a.db, a.user.id),
  ]);
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Assignments</h2>
        <LearnerAssignments
          items={assignments.map((x) => ({
            id: x.id,
            title: x.title,
            className: x.className,
            kind: x.kind,
            lessonId: x.lessonId,
            dueAt: x.dueAt?.toISOString() ?? null,
            state: x.state,
            projectId: x.projectId,
          }))}
        />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Classes I am in</h2>
        {classes.length === 0 ? (
          <p className="text-stone-400">You are not in a class yet.</p>
        ) : (
          <ul data-testid="my-classes">
            {classes.map((c) => (
              <li key={c.id}>
                {c.name}
                {c.teacher && <span className="text-stone-400"> · {c.teacher}</span>}
                {c.archivedAt && <span className="text-stone-400"> (archived)</span>}
              </li>
            ))}
          </ul>
        )}
        <JoinForm />
      </section>
    </div>
  );
}
