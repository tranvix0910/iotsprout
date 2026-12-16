import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { AccountsOff, fmtDate, input, Page, primary } from "@/components/ui";
import { AdminNav } from "@/features/admin/AdminNav";
import { searchUsers } from "@/features/admin/repo";
import { ADMIN } from "@/features/platform/http";
import { requirePageUser } from "@/features/platform/pageGuard";

export const metadata: Metadata = { title: "Admin: users", robots: { index: false } };

export default function UsersPage(props: PageProps<"/admin/users">) {
  return (
    <>
      <SiteHeader title="Admin" />
      <Page title="Users" wide>
        <AdminNav />
        <Suspense fallback={<p className="text-stone-400">Loading…</p>}>
          <Users searchParams={props.searchParams} />
        </Suspense>
      </Page>
    </>
  );
}

async function Users({
  searchParams,
}: {
  searchParams: PageProps<"/admin/users">["searchParams"];
}) {
  const a = await requirePageUser("/admin/users", ADMIN);
  if ("off" in a) return <AccountsOff />;
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.slice(0, 100) ?? "";
  const rows = await searchUsers(a.db, q);
  return (
    <div className="flex flex-col gap-4">
      <form role="search" className="flex gap-2">
        <label htmlFor="user-q" className="sr-only">
          Search users
        </label>
        <input
          id="user-q"
          name="q"
          defaultValue={q}
          placeholder="Email, name or handle"
          className={`${input} w-72`}
        />
        <button type="submit" className={primary}>
          Search
        </button>
      </form>
      {rows.length === 0 ? (
        <p className="text-stone-400">No users match.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-stone-800 text-sm" data-testid="user-list">
          {rows.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 py-2">
              <Link
                href={`/admin/users/${u.id}`}
                className="font-medium text-sprout hover:underline"
              >
                {u.email ?? u.name ?? u.id}
              </Link>
              <span className="text-stone-400">{u.name}</span>
              <span className="rounded bg-stone-800 px-1.5 text-xs">{u.role}</span>
              {u.suspendedAt && (
                <span className="rounded bg-red-400/20 px-1.5 text-xs text-red-300">suspended</span>
              )}
              <span className="ml-auto text-xs text-stone-400">joined {fmtDate(u.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
