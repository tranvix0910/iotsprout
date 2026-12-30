import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { PixelIcon } from "@/components/pixel";
import { SiteHeader } from "@/components/SiteHeader";
import { findCourse } from "@/features/lessons/catalog";
import {
  LEVELS,
  ROBOT_COURSES,
  ROBOT_TYPES,
  robotHref,
  robotLevel,
  robotsByLevel,
} from "@/features/robot/site";

export const metadata: Metadata = {
  title: "Robotics",
  description:
    "Design, wire and program robots, self-driving cars, drones, arms, walkers and boats in Arduino, and run them in a 3D physics sandbox.",
  alternates: { canonical: "/robotics" },
};

export default function RoboticsPage() {
  return (
    <>
      <SiteHeader title="Robotics" />
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-6 py-10">
        <section className="flex flex-col gap-4">
          <h1 className="text-3xl font-bold">Robotics</h1>
          <p className="text-lg text-stone-300">
            Build a robot, wire it on the circuit canvas, write its Arduino code and watch it run in
            a 3D physics sandbox. The same firmware that would run on the real board drives the
            motors, and the sensors read the simulated world.
          </p>
          <p className="text-stone-400">
            {ROBOT_TYPES.length} robot types, from a two-wheel car to drones, walkers, boats and
            assistive robots. Every one has its parts, its physics in plain words and a starter
            project.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/robotics/catalog" className="pixel-button px-4 py-2 font-medium">
              Browse all robot types
            </Link>
            <Link
              href="/robotics/simulator"
              className="rounded-md border border-stone-600 px-4 py-2 font-medium text-stone-100 hover:border-stone-400"
            >
              Open the robot simulator
            </Link>
            <Link
              href="/robotics/competitions"
              className="rounded-md border border-stone-600 px-4 py-2 font-medium text-stone-100 hover:border-stone-400"
            >
              Competitions and leaderboards
            </Link>
          </div>
        </section>

        <section aria-labelledby="path" className="flex flex-col gap-6">
          <h2 id="path" className="text-2xl font-semibold">
            Learning path
          </h2>
          <ol className="flex flex-col gap-6">
            {LEVELS.map((l, i) => (
              <li key={l.level} className="rounded-lg border border-stone-800 p-5">
                <h3 className="flex items-center gap-3 text-xl font-semibold">
                  <PixelIcon name={l.level} scale={3} />
                  {i + 1}. {l.title}
                </h3>
                <p className="mt-2 text-stone-300">{l.text}</p>
                <h4 className="mt-4 text-sm font-semibold text-stone-400">Courses, in order</h4>
                <ol className="mt-2 flex flex-col gap-1" data-testid={`path-${l.level}`}>
                  {coursesAt(l.level).map((c) => (
                    <li key={c.slug}>
                      <CourseLink slug={c.slug} title={c.title} />
                      {c.theory && <span className="ml-2 text-xs text-stone-400">Theory</span>}
                    </li>
                  ))}
                </ol>
                <h4 className="mt-4 text-sm font-semibold text-stone-400">Robots</h4>
                <ul className="mt-2 flex flex-wrap gap-2 text-sm">
                  {robotsByLevel(l.level).map((r) => (
                    <li key={r.id}>
                      <Link
                        href={robotHref(r)}
                        className="inline-block rounded-full border border-stone-700 px-2.5 py-0.5 text-stone-300 hover:border-sprout hover:text-stone-100"
                      >
                        <span className="font-mono text-stone-400">{r.id}</span> {r.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="courses" className="flex flex-col gap-4">
          <h2 id="courses" className="text-2xl font-semibold">
            Courses
          </h2>
          <p className="text-stone-400">
            Every robotics course, from beginner to advanced. The theory courses teach the maths and
            physics in small sketches; the robot courses use it on robots in the sandbox, with
            auto-graded runs.
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {ROBOT_COURSES.map((c) => (
              <li key={c.slug} className="rounded-lg border border-stone-800 p-4">
                <h3 className="font-semibold text-stone-100">
                  <CourseLink slug={c.slug} title={c.title} />
                </h3>
                <p className="mt-1 text-xs text-stone-400">
                  {robotLevelLabel(c.wave)}
                  {c.theory ? " · Theory" : ""}
                  {findCourse(c.slug) ? "" : " · coming soon"}
                </p>
                {c.robots.length > 0 && (
                  <p className="mt-2 text-sm text-stone-400">
                    {c.robots.map((id, i) => {
                      const r = ROBOT_TYPES.find((t) => t.id === id)!;
                      return (
                        <span key={id}>
                          {i > 0 && ", "}
                          <Link href={robotHref(r)} className="hover:text-stone-100">
                            {r.name}
                          </Link>
                        </span>
                      );
                    })}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

const coursesAt = (level: string) => ROBOT_COURSES.filter((c) => robotLevel(c.wave) === level);

function CourseLink({ slug, title }: { slug: string; title: string }) {
  return findCourse(slug) ? (
    <Link href={`/courses/${slug}`} className="underline hover:text-sprout">
      {title}
    </Link>
  ) : (
    <span>
      {title} <span className="text-xs text-stone-400">(coming soon)</span>
    </span>
  );
}

function robotLevelLabel(wave: string) {
  const l = robotLevel(wave);
  return l[0]!.toUpperCase() + l.slice(1);
}
