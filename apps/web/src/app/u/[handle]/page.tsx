import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getSessionUser } from "@/auth";
import { SiteHeader } from "@/components/SiteHeader";
import { fmtDate } from "@/components/ui";
import { getDb } from "@/db";
import { ReportButton } from "@/features/admin/ReportButton";
import { catalog } from "@/features/lessons/catalog";
import { publicProfile } from "@/features/profile/profile";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage(props: PageProps<"/u/[handle]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
        <Suspense fallback={<p className="text-stone-400">Loading…</p>}>
          <Profile params={props.params} />
        </Suspense>
      </main>
    </>
  );
}

async function Profile({ params }: { params: PageProps<"/u/[handle]">["params"] }) {
  await connection();
  const { handle } = await params;
  const db = getDb();
  // A private, suspended or missing profile is the same 404, so none can be probed.
  const p = db ? await publicProfile(db, handle.toLowerCase(), catalog()) : undefined;
  if (!p) notFound();
  const viewer = await getSessionUser();
  return (
    <article className="flex flex-col gap-6" data-testid="profile">
      <header className="flex items-center gap-4">
        {p.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- provider avatars come from many hosts
          <img src={p.image} alt="" width={64} height={64} className="rounded-full" />
        ) : (
          <span
            aria-hidden
            className="flex size-16 items-center justify-center rounded-full bg-stone-800 text-xl font-semibold"
          >
            {p.initials}
          </span>
        )}
        <div className="flex flex-col">
          <h1 className="text-2xl font-bold">{p.name ?? `@${p.handle}`}</h1>
          <span className="text-stone-400">
            @{p.handle} · member since {fmtDate(p.memberSince).slice(0, 10)}
          </span>
        </div>
        <div className="ml-auto flex items-center gap-2 text-sm">
          <ReportButton target={{ handle: p.handle }} signedIn={!!viewer} />
        </div>
      </header>
      {p.courses && (
        <section className="flex flex-col gap-2" data-testid="profile-courses">
          <h2 className="text-lg font-semibold">Completed courses</h2>
          {p.courses.length === 0 ? (
            <p className="text-stone-400">No completed courses yet.</p>
          ) : (
            <ul>
              {p.courses.map((c) => (
                <li key={c.slug}>
                  <Link href={`/courses/${c.slug}`} className="text-sprout hover:underline">
                    {c.title}
                  </Link>
                  {c.certificate && (
                    <>
                      {" · "}
                      <Link
                        href={`/certificates/${c.certificate}`}
                        className="text-sprout hover:underline"
                      >
                        Certificate
                      </Link>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {p.projects && (
        <section className="flex flex-col gap-2" data-testid="profile-projects">
          <h2 className="text-lg font-semibold">Public projects</h2>
          {p.projects.length === 0 ? (
            <p className="text-stone-400">No public projects yet.</p>
          ) : (
            <ul>
              {p.projects.map((x) => (
                <li key={x.id}>
                  <Link
                    href={`/playground?project=${x.id}`}
                    className="text-sprout hover:underline"
                  >
                    {x.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </article>
  );
}
