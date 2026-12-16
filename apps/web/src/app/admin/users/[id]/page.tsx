import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { AccountsOff, fmtDate, Page } from "@/components/ui";
import { AdminNav } from "@/features/admin/AdminNav";
import { UserActions } from "@/features/admin/UserActions";
import { userDetail } from "@/features/admin/repo";
import { isBootstrapAdmin } from "@/features/auth/roles";
import { ADMIN } from "@/features/platform/http";
import { requirePageUser } from "@/features/platform/pageGuard";

export const metadata: Metadata = { title: "Admin: user", robots: { index: false } };

export default function UserPage(props: PageProps<"/admin/users/[id]">) {
  return (
    <>
      <SiteHeader title="Admin" />
      <Page title="User" wide>
        <AdminNav />
        <Suspense fallback={<p className="text-stone-400">Loading…</p>}>
          <Detail params={props.params} />
        </Suspense>
      </Page>
    </>
  );
}

async function Detail({ params }: { params: PageProps<"/admin/users/[id]">["params"] }) {
  const { id } = await params;
  const a = await requirePageUser(`/admin/users/${id}`, ADMIN);
  if ("off" in a) return <AccountsOff />;
  const u = await userDetail(a.db, id.slice(0, 100));
  if (!u) notFound();
  return (
    <div className="flex flex-col gap-6 text-sm">
      <dl className="grid grid-cols-[8rem_1fr] gap-1">
        <dt className="text-stone-400">Email</dt>
        <dd data-testid="user-email">{u.email}</dd>
        <dt className="text-stone-400">Name</dt>
        <dd>{u.name}</dd>
        <dt className="text-stone-400">Handle</dt>
        <dd>{u.handle ? `@${u.handle}` : "–"}</dd>
        <dt className="text-stone-400">Joined</dt>
        <dd>{fmtDate(u.createdAt)}</dd>
        <dt className="text-stone-400">Status</dt>
        <dd data-testid="user-status">
          {u.suspendedAt ? `Suspended since ${fmtDate(u.suspendedAt)}` : "Active"}
        </dd>
      </dl>
      <UserActions
        id={u.id}
        role={u.role}
        suspended={!!u.suspendedAt}
        self={u.id === a.user.id}
        pinned={isBootstrapAdmin(u.email)}
      />
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Courses</h2>
        {u.courses.length === 0 ? (
          <p className="text-stone-400">No lessons started.</p>
        ) : (
          <ul>
            {u.courses.map((c) => (
              <li key={c.course}>
                {c.course}: {c.completed} lessons completed, {c.started} in progress
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Projects</h2>
        {u.projects.length === 0 ? (
          <p className="text-stone-400">No projects.</p>
        ) : (
          <ul>
            {u.projects.map((p) => (
              <li key={p.id} className="flex gap-2">
                {p.isPublic ? (
                  <Link
                    href={`/playground?project=${p.id}`}
                    className="text-sprout hover:underline"
                  >
                    {p.name}
                  </Link>
                ) : (
                  <span>{p.name}</span>
                )}
                <span className="text-stone-400">
                  {p.isPublic ? "public" : "private"} · {fmtDate(p.updatedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
