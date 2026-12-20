import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getSessionUser } from "@/auth";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { getDb } from "@/db";
import { COMPETITIONS, type Competition } from "@/features/competitions/list";
import { leaderboard } from "@/features/competitions/repo";
import { ROBOT_TYPES, robotHref } from "@/features/robot/site";

export const metadata: Metadata = {
  title: "Robot competitions",
  description:
    "Mini sumo against a built-in opponent, a line-following race and a drone gate race, timed by the server and ranked on leaderboards.",
  alternates: { canonical: "/robotics/competitions" },
};

export default function CompetitionsPage() {
  return (
    <>
      <SiteHeader title="Competitions" />
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-6 py-10">
        <nav aria-label="Breadcrumb" className="flex gap-2 text-sm text-stone-400">
          <Link href="/robotics" className="hover:text-stone-200">
            Robotics
          </Link>
        </nav>
        <section className="flex flex-col gap-3">
          <h1 className="text-3xl font-bold">Competitions</h1>
          <p className="text-lg text-stone-300">
            Open a starter, improve its code, and press <strong>Submit run</strong> in the Sandbox
            tab. The server compiles your sketch and runs it again in the official robot and arena;
            only a run where every check passes gets a time. The simulation is deterministic, so the
            same code always gets the same time.
          </p>
          <p className="text-sm text-stone-400">
            Fair play: the robot, the circuit and the arena are fixed, only your code is sent; the
            time comes from the server&apos;s run, never from your browser; you can submit a few
            runs a minute, and a run replaces your entry only when it is faster. Names are your
            profile handle, or &quot;Learner&quot;.
          </p>
        </section>
        <Suspense fallback={<p className="text-stone-400">Loading the leaderboards…</p>}>
          <Boards />
        </Suspense>
        <p className="text-stone-300">
          New to these robots? The{" "}
          <Link href="/courses/competitions" className="text-sprout underline">
            Competitions course
          </Link>{" "}
          builds each starter step by step.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}

async function Boards() {
  await connection();
  const db = getDb();
  const viewer = db ? await getSessionUser() : null;
  const boards = await Promise.all(
    COMPETITIONS.map(async (c) => ({
      c,
      entries: db ? await leaderboard(db, c.id, viewer?.id) : undefined,
    })),
  );
  return (
    <>
      {boards.map(({ c, entries }) => (
        <Board key={c.id} c={c} entries={entries} />
      ))}
    </>
  );
}

function Board({
  c,
  entries,
}: {
  c: Competition;
  entries: Awaited<ReturnType<typeof leaderboard>> | undefined;
}) {
  const robot = ROBOT_TYPES.find((r) => r.id === c.robot);
  return (
    <section
      id={c.id}
      aria-labelledby={`${c.id}-title`}
      className="flex flex-col gap-3"
      data-competition={c.id}
    >
      <h2 id={`${c.id}-title`} className="text-2xl font-semibold">
        {c.title}
      </h2>
      <p className="text-stone-300">{c.summary}</p>
      <div className="flex flex-wrap gap-3 text-sm">
        <Link
          href={`/playground?example=${c.example}`}
          className="rounded-md bg-sprout px-3 py-1.5 font-medium text-ink hover:bg-sprout-deep"
          data-testid={`open-${c.id}`}
        >
          Open the starter
        </Link>
        {robot && (
          <Link href={robotHref(robot)} className="self-center text-sprout underline">
            About the {robot.name.toLowerCase()}
          </Link>
        )}
      </div>
      {!entries ? (
        <p className="text-sm text-stone-400">
          Leaderboards need accounts, which this server does not have set up.
        </p>
      ) : entries.length === 0 ? (
        <p className="text-sm text-stone-400" data-testid={`board-${c.id}`}>
          No runs yet. Be the first.
        </p>
      ) : (
        <table className="w-full max-w-xl text-left text-sm" data-testid={`board-${c.id}`}>
          <caption className="sr-only">
            {c.title} leaderboard: {c.measures.toLowerCase()}
          </caption>
          <thead className="text-stone-400">
            <tr>
              <th scope="col" className="py-1 pr-4">
                Rank
              </th>
              <th scope="col" className="py-1 pr-4">
                Name
              </th>
              <th scope="col" className="py-1 pr-4">
                {c.measures}
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr
                key={e.rank}
                className={e.you ? "text-sprout" : "text-stone-200"}
                data-you={e.you || undefined}
              >
                <td className="py-1 pr-4">{e.rank}</td>
                <td className="py-1 pr-4">
                  {e.name}
                  {e.you && " (you)"}
                </td>
                <td className="py-1 pr-4 font-mono">{(e.timeMs / 1000).toFixed(2)} s</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
