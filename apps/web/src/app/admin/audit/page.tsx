import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { AccountsOff, fmtDate, Page } from "@/components/ui";
import { AdminNav } from "@/features/admin/AdminNav";
import { listAudit } from "@/features/admin/repo";
import { ADMIN } from "@/features/platform/http";
import { requirePageUser } from "@/features/platform/pageGuard";

export const metadata: Metadata = { title: "Admin: audit log", robots: { index: false } };

export default function AuditPage() {
  return (
    <>
      <SiteHeader title="Admin" />
      <Page title="Audit log" wide>
        <AdminNav />
        <p className="text-sm text-stone-400">
          Every admin action, newest first. The log is read-only; deleted accounts show as
          &ldquo;deleted user&rdquo;.
        </p>
        <Suspense fallback={<p className="text-stone-400">Loading…</p>}>
          <Log />
        </Suspense>
      </Page>
    </>
  );
}

const th = "border-b border-stone-700 px-2 py-1 text-left font-medium text-stone-300";
const td = "border-b border-stone-800 px-2 py-1 align-top";

async function Log() {
  const a = await requirePageUser("/admin/audit", ADMIN);
  if ("off" in a) return <AccountsOff />;
  const rows = await listAudit(a.db);
  if (!rows.length) return <p className="text-stone-400">No admin actions yet.</p>;
  return (
    <table className="w-full text-sm" data-testid="audit-log">
      <thead>
        <tr>
          <th className={th}>When</th>
          <th className={th}>Who</th>
          <th className={th}>What</th>
          <th className={th}>About</th>
          <th className={th}>Why</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className={td}>{fmtDate(r.createdAt)}</td>
            <td className={td}>{r.actorEmail ?? "deleted user"}</td>
            <td className={td}>
              {r.action}
              {r.details && "from" in r.details && ` (${r.details.from} → ${r.details.to})`}
            </td>
            <td className={td}>
              {r.targetEmail ?? (r.target ? "" : "–")}
              {r.target && <span className="block text-xs text-stone-500">{r.target}</span>}
            </td>
            <td className={td}>{r.reason}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
