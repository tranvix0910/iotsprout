import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { AccountsOff, fmtDate, Page, primary } from "@/components/ui";
import { submissionForTeacher } from "@/features/classroom/repo";
import { TEACHERS, UUID } from "@/features/platform/http";
import { requirePageUser } from "@/features/platform/pageGuard";

export const metadata: Metadata = { title: "Submission", robots: { index: false } };

export default function SubmissionPage(props: PageProps<"/teach/submissions/[id]">) {
  return (
    <>
      <SiteHeader title="Teach" />
      <Page title="Submitted project">
        <Suspense fallback={<p className="text-stone-400">Loading…</p>}>
          <Submission params={props.params} />
        </Suspense>
      </Page>
    </>
  );
}

async function Submission({ params }: { params: PageProps<"/teach/submissions/[id]">["params"] }) {
  const { id } = await params;
  const a = await requirePageUser(`/teach/submissions/${id}`, TEACHERS);
  if ("off" in a) return <AccountsOff />;
  const s = UUID.test(id) ? await submissionForTeacher(a.db, a.user.id, id) : undefined;
  if (!s) notFound();
  return (
    <div className="flex flex-col gap-4 text-sm">
      <dl className="grid grid-cols-[8rem_1fr] gap-1">
        <dt className="text-stone-400">Assignment</dt>
        <dd>{s.assignment}</dd>
        <dt className="text-stone-400">Learner</dt>
        <dd>{s.learner ?? s.learnerEmail}</dd>
        <dt className="text-stone-400">Project</dt>
        <dd>{s.name}</dd>
        <dt className="text-stone-400">Handed in</dt>
        <dd>{fmtDate(s.submittedAt)}</dd>
        <dt className="text-stone-400">Parts</dt>
        <dd>{s.data.parts.length}</dd>
      </dl>
      <div>
        <Link href={`/playground?submission=${s.id}`} className={primary}>
          Open in the playground (read-only)
        </Link>
      </div>
      <pre className="max-h-96 overflow-auto rounded-md bg-stone-900 p-3 font-mono text-xs">
        {s.data.code}
      </pre>
    </div>
  );
}
