import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { currentAuthStatus, getSessionUser } from "@/auth";
import { SiteHeader } from "@/components/SiteHeader";
import { getDb } from "@/db";
import { ProjectList } from "@/features/projects/ProjectList";
import { listProjects } from "@/features/projects/repo";

export const metadata: Metadata = { title: "My projects", robots: { index: false } };

export default function ProjectsPage() {
  return (
    <>
      <SiteHeader title="My projects" />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
        <h1 className="text-2xl font-bold">My projects</h1>
        <Suspense fallback={<p className="text-stone-400">Loading your projects…</p>}>
          <Projects />
        </Suspense>
      </main>
    </>
  );
}

async function Projects() {
  await connection();
  const db = getDb();
  if (!currentAuthStatus().enabled || !db)
    return (
      <p role="status" className="text-signal">
        Accounts are not configured on this server, so projects cannot be saved here. Use Export in
        the playground to keep a copy.
      </p>
    );
  const user = await getSessionUser();
  if (!user) redirect(`/signin?callbackUrl=${encodeURIComponent("/projects")}`);
  const rows = await listProjects(db, user.id);
  return (
    <ProjectList
      initial={rows.map((p) => ({
        id: p.id,
        name: p.name,
        isPublic: p.isPublic,
        updatedAt: p.updatedAt.toISOString(),
      }))}
    />
  );
}
