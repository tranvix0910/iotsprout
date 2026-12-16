import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { AccountsOff, Page } from "@/components/ui";
import { JoinForm } from "@/features/classroom/JoinForm";
import { requirePageUser } from "@/features/platform/pageGuard";

export const metadata: Metadata = { title: "Join a class", robots: { index: false } };

/** The teacher's join link, /join?code=ABCD2345; signed-out visitors sign in first. */
export default function JoinPage(props: PageProps<"/join">) {
  return (
    <>
      <SiteHeader title="Join a class" />
      <Page title="Join a class">
        <Suspense fallback={<p className="text-stone-400">Loading…</p>}>
          <Join searchParams={props.searchParams} />
        </Suspense>
      </Page>
    </>
  );
}

async function Join({ searchParams }: { searchParams: PageProps<"/join">["searchParams"] }) {
  const raw = (await searchParams).code;
  const code = ((Array.isArray(raw) ? raw[0] : raw) ?? "").slice(0, 40);
  const a = await requirePageUser(code ? `/join?code=${encodeURIComponent(code)}` : "/join");
  if ("off" in a) return <AccountsOff />;
  return (
    <div className="flex flex-col gap-4">
      <JoinForm code={code} />
      <Link href="/dashboard" className="text-sm text-sprout hover:underline">
        Go to your dashboard
      </Link>
    </div>
  );
}
