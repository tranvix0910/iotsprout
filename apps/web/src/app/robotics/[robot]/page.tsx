import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { BlockDiagram } from "@/features/lessons/BlockDiagram";
import { findCourse } from "@/features/lessons/catalog";
import {
  ROBOT_GROUPS,
  ROBOT_TYPES,
  boardText,
  coursesOf,
  partName,
  robotHref,
  robotLevel,
  starterOf,
} from "@/features/robot/site";

export function generateStaticParams() {
  return ROBOT_TYPES.map((r) => ({ robot: r.slug }));
}

const find = (slug: string) => ROBOT_TYPES.find((r) => r.slug === slug);

export async function generateMetadata(props: PageProps<"/robotics/[robot]">): Promise<Metadata> {
  const r = find((await props.params).robot);
  return r
    ? { title: r.name, description: r.summary, alternates: { canonical: robotHref(r) } }
    : {};
}

export default function RobotTypePage(props: PageProps<"/robotics/[robot]">) {
  return (
    <Suspense fallback={<SiteHeader />}>
      <RobotType params={props.params} />
    </Suspense>
  );
}

/**
 * One robot type: what it is, how it moves, its parts, the physics in plain words, its starter
 * project and its lessons. A template every robot track fills in through @iotsprout/robot's
 * ROBOT_TYPES; entries without lessons yet say so.
 */
async function RobotType({ params }: { params: PageProps<"/robotics/[robot]">["params"] }) {
  const r = find((await params).robot);
  if (!r) notFound();
  const group = ROBOT_GROUPS[r.group];
  const siblings = ROBOT_TYPES.filter((x) => x.group === r.group);
  const i = siblings.indexOf(r);
  const prev = siblings[i - 1];
  const next = siblings[i + 1];
  const courses = coursesOf(r);
  const behaviour = r.group === "A";
  const example = starterOf(r);
  return (
    <>
      <SiteHeader title={r.name} />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-6 py-10" data-robot={r.id}>
        <nav aria-label="Breadcrumb" className="flex gap-2 text-sm text-stone-400">
          <Link href="/robotics" className="hover:text-stone-200">
            Robotics
          </Link>
          <span aria-hidden>/</span>
          <Link href={`/robotics/catalog#group-${r.group}`} className="hover:text-stone-200">
            {group.title}
          </Link>
        </nav>
        <header className="flex flex-col gap-2">
          <p className="text-sm text-stone-400">
            <span className="font-mono">{r.id}</span> ·{" "}
            <span className="capitalize">{robotLevel(r.wave)}</span>
          </p>
          <h1 className="text-3xl font-bold">{r.name}</h1>
          <p className="text-lg text-stone-300">{r.summary}</p>
        </header>

        <section aria-labelledby="moves">
          <h2 id="moves" className="text-xl font-semibold">
            {behaviour ? "What it needs" : "How it moves"}
          </h2>
          <p className="mt-2 text-stone-300">{r.mechanism}.</p>
          {r.algorithm && (
            <p className="mt-2 text-stone-300">
              <span className="text-stone-400">What you program: </span>
              {r.algorithm}.
            </p>
          )}
          <p className="mt-2 text-sm text-stone-400">Boards: {boardText(r.boards)}.</p>
        </section>

        <section aria-labelledby="physics">
          <h2 id="physics" className="text-xl font-semibold">
            The physics in plain words
          </h2>
          <p className="mt-2 text-stone-300" data-testid="robot-physics">
            {r.physics ?? group.physics}
          </p>
          <BlockDiagram source={r.diagram ?? group.diagram} />
          <p className="mt-2 text-stone-300">
            <span className="text-stone-400">In the simulator: </span>
            {r.simulation}.
          </p>
        </section>

        <section aria-labelledby="parts">
          <h2 id="parts" className="text-xl font-semibold">
            Parts
          </h2>
          <ul className="mt-2 list-disc pl-6 text-stone-300" data-testid="robot-parts">
            {r.parts.map((p) => (
              <li key={p}>{partName(p)}</li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="starter">
          <h2 id="starter" className="text-xl font-semibold">
            Starter project
          </h2>
          <p className="mt-2 text-stone-300">{r.starter}.</p>
          {example ? (
            <Link
              href={`/playground?example=${example}`}
              data-testid="open-starter"
              className="mt-3 inline-block rounded-md bg-sprout px-4 py-2 font-medium text-ink hover:bg-sprout-deep"
            >
              {r.example ? "Open the starter project" : "Open the 2WD obstacle avoider"}
            </Link>
          ) : (
            <p className="mt-2 text-sm text-stone-400">
              The ready-made sandbox for this robot is coming in a later release.
            </p>
          )}
        </section>

        <section aria-labelledby="lessons">
          <h2 id="lessons" className="text-xl font-semibold">
            Lessons
          </h2>
          {courses.length ? (
            <ul className="mt-2 list-disc pl-6 text-stone-300">
              {courses.map((c) => (
                <li key={c.slug}>
                  {findCourse(c.slug) ? (
                    <Link href={`/courses/${c.slug}`} className="underline hover:text-stone-100">
                      {c.title}
                    </Link>
                  ) : (
                    <>
                      {c.title} <span className="text-sm text-stone-400">(coming soon)</span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          ) : r.example ? (
            <p className="mt-2 text-stone-400" data-testid="starter-only">
              No graded lesson uses this robot yet: its starter project is a sandbox to explore on
              your own.
            </p>
          ) : (
            <p className="mt-2 text-stone-400">
              No course covers this robot yet; it is in the sandbox catalog for your own projects.
            </p>
          )}
        </section>

        <nav
          aria-label="More robots"
          className="flex justify-between gap-4 border-t border-stone-800 pt-4 text-sm"
        >
          {prev ? (
            <Link href={robotHref(prev)} className="text-stone-300 hover:text-stone-100">
              ← {prev.name}
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link href={robotHref(next)} className="text-right text-stone-300 hover:text-stone-100">
              {next.name} →
            </Link>
          )}
        </nav>
      </main>
      <SiteFooter />
    </>
  );
}
