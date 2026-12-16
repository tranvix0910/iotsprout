import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { AccountsOff, Page } from "@/components/ui";
import { getSettings } from "@/features/account/account";
import { SettingsForm } from "@/features/account/SettingsForm";
import { requirePageUser } from "@/features/platform/pageGuard";

export const metadata: Metadata = { title: "Settings", robots: { index: false } };

export default function SettingsPage() {
  return (
    <>
      <SiteHeader title="Settings" />
      <Page title="Settings">
        <Suspense fallback={<p className="text-stone-400">Loading…</p>}>
          <Settings />
        </Suspense>
      </Page>
    </>
  );
}

async function Settings() {
  const a = await requirePageUser("/settings");
  if ("off" in a) return <AccountsOff />;
  const s = await getSettings(a.db, a.user.id);
  if (!s) notFound();
  return <SettingsForm initial={s} />;
}
