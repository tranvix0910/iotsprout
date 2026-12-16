import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { AccountsOff, Page } from "@/components/ui";
import { ClassList } from "@/features/classroom/ClassList";
import { teacherClasses } from "@/features/classroom/repo";
import { TEACHERS } from "@/features/platform/http";
import { requirePageUser } from "@/features/platform/pageGuard";

export const metadata: Metadata = { title: "My classes", robots: { index: false } };

export default function TeachPage() {
  return (
    <>
      <SiteHeader title="Teach" />
      <Page title="My classes">
        <Suspense fallback={<p className="text-stone-400">Loading…</p>}>
          <Classes />
        </Suspense>
      </Page>
    </>
  );
}

async function Classes() {
  const a = await requirePageUser("/teach", TEACHERS);
  if ("off" in a) return <AccountsOff />;
  const rows = await teacherClasses(a.db, a.user.id);
  return (
    <ClassList
      initial={rows.map((c) => ({
        id: c.id,
        name: c.name,
        members: c.members,
        archived: !!c.archivedAt,
      }))}
    />
  );
}
