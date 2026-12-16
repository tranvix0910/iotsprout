import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { AccountsOff, Page } from "@/components/ui";
import { AdminNav } from "@/features/admin/AdminNav";
import { ReportQueue } from "@/features/admin/ReportQueue";
import { listReports } from "@/features/admin/repo";
import { ADMIN } from "@/features/platform/http";
import { requirePageUser } from "@/features/platform/pageGuard";

export const metadata: Metadata = { title: "Admin: reports", robots: { index: false } };

export default function ReportsPage() {
  return (
    <>
      <SiteHeader title="Admin" />
      <Page title="Reports" wide>
        <AdminNav />
        <Suspense fallback={<p className="text-stone-400">Loading…</p>}>
          <Queue />
        </Suspense>
      </Page>
    </>
  );
}

async function Queue() {
  const a = await requirePageUser("/admin/reports", ADMIN);
  if ("off" in a) return <AccountsOff />;
  const rows = await listReports(a.db, "open");
  return (
    <ReportQueue
      reports={rows.map((r) => ({
        id: r.id,
        reason: r.reason,
        note: r.note,
        createdAt: r.createdAt.toISOString(),
        reporter: r.reporter.email ?? r.reporter.id,
        project: r.project,
        handle: r.profile?.handle ?? null,
        owner: r.owner.email ?? r.owner.id,
        ownerId: r.owner.id,
        ownerSuspended: r.owner.suspended,
      }))}
    />
  );
}
