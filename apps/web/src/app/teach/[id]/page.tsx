import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { AccountsOff, Page } from "@/components/ui";
import { ClassManager } from "@/features/classroom/ClassManager";
import { classResults } from "@/features/classroom/repo";
import { lessonTitles, stepCounts } from "@/features/lessons/catalog";
import { TEACHERS, UUID } from "@/features/platform/http";
import { requirePageUser } from "@/features/platform/pageGuard";

export const metadata: Metadata = { title: "Class", robots: { index: false } };

export default function ClassPage(props: PageProps<"/teach/[id]">) {
  return (
    <>
      <SiteHeader title="Teach" />
      <Page title="Class" wide>
        <Link href="/teach" className="text-sm text-stone-400 hover:text-stone-200">
          All classes
        </Link>
        <Suspense fallback={<p className="text-stone-400">Loading…</p>}>
          <Class params={props.params} />
        </Suspense>
      </Page>
    </>
  );
}

async function origin() {
  if (process.env.AUTH_URL) return new URL(process.env.AUTH_URL).origin;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost"}`;
}

async function Class({ params }: { params: PageProps<"/teach/[id]">["params"] }) {
  const { id } = await params;
  const a = await requirePageUser(`/teach/${id}`, TEACHERS);
  if ("off" in a) return <AccountsOff />;
  // Someone else's class is a 404, the same as one that does not exist.
  const r = UUID.test(id) ? await classResults(a.db, a.user.id, id) : undefined;
  if (!r) notFound();
  const titles = lessonTitles();
  const steps = stepCounts();
  // Columns for the lessons that are assigned or that some learner has started.
  const used = new Set([
    ...r.assignments.flatMap((x) => (x.lessonId ? [x.lessonId] : [])),
    ...r.learners.flatMap((l) => Object.keys(l.lessons)),
  ]);
  return (
    <>
      <h2 className="text-xl font-semibold" data-testid="class-name">
        {r.class.name}
      </h2>
      <ClassManager
        origin={await origin()}
        lessons={[...titles].map(([lid, title]) => ({ id: lid, title }))}
        c={{
          id: r.class.id,
          name: r.class.name,
          joinCode: r.class.joinCode,
          codeExpiresAt: r.class.codeExpiresAt.toISOString(),
          archived: !!r.class.archivedAt,
          members: r.learners.map((l) => ({ id: l.id, name: l.name, email: l.email })),
          assignments: r.assignments.map((x) => ({
            id: x.id,
            title: x.title,
            kind: x.kind,
            dueAt: x.dueAt?.toISOString() ?? null,
          })),
        }}
        results={{
          lessons: [...titles.keys()]
            .filter((lid) => used.has(lid))
            .map((lid) => ({ id: lid, title: titles.get(lid)!, steps: steps.get(lid) ?? 0 })),
          learners: r.learners.map((l) => ({
            id: l.id,
            name: l.name ?? l.email ?? l.id,
            lessons: l.lessons,
            quizzes: l.quizzes,
            checkpoints: Object.entries(l.checkpoints).map(([key, v]) => ({
              key,
              passed: v.passed,
              reason: v.reason,
            })),
            assignments: Object.fromEntries(
              Object.entries(l.assignments).map(([k, v]) => [
                k,
                { state: v.state, submissionId: v.submissionId },
              ]),
            ),
          })),
        }}
      />
    </>
  );
}
