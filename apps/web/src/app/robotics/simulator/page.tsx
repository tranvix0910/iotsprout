import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { PixelIcon } from "@/components/pixel";
import { SiteHeader } from "@/components/SiteHeader";
import {
  GROUP_ICONS,
  ROBOT_GROUPS,
  ROBOT_TYPES,
  robotHref,
  robotLevel,
  robotsByGroup,
  sandboxHref,
  starterOf,
} from "@/features/robot/site";

export const metadata: Metadata = {
  title: "Robot simulator",
  description:
    "Pick any robot, car, drone, walker, arm or boat and run its Arduino starter in the 3D physics sandbox, right in your browser.",
  alternates: { canonical: "/robotics/simulator" },
};

const READY = ROBOT_TYPES.filter((r) => starterOf(r)).length;

/** Every robot type in one place, each opening its starter project in the 3D sandbox. */
export default function RobotSimulatorPage() {
  return (
    <>
      <SiteHeader title="Robot simulator" />
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 py-10">
        <nav aria-label="Breadcrumb" className="text-sm text-stone-400">
          <Link href="/robotics" className="hover:text-stone-200">
            Robotics
          </Link>
        </nav>
        <header className="-mt-6 flex flex-col gap-3">
          <h1 className="text-3xl font-bold">Robot simulator</h1>
          <p className="text-lg text-stone-300">
            Pick a robot and it opens in the 3D sandbox with its circuit and Arduino code. Press
            Run: the firmware drives the motors and the sensors read the simulated world. Change the
            code and run it again.
          </p>
          <p className="text-stone-400" data-testid="sim-count">
            {READY} of {ROBOT_TYPES.length} robot types are ready to run.
          </p>
        </header>
        <nav aria-label="Groups" className="-mt-4 flex flex-wrap gap-2 text-sm">
          {robotsByGroup().map(({ group }) => (
            <a
              key={group}
              href={`#sim-${group}`}
              className="rounded-full border border-stone-700 px-2.5 py-0.5 text-stone-300 hover:border-sprout"
            >
              {ROBOT_GROUPS[group].title}
            </a>
          ))}
        </nav>
        {robotsByGroup().map(({ group, robots }) => (
          <section
            key={group}
            id={`sim-${group}`}
            aria-labelledby={`sim-h-${group}`}
            className="flex flex-col gap-3"
          >
            <h2 id={`sim-h-${group}`} className="flex items-center gap-3 text-2xl font-semibold">
              <PixelIcon name={GROUP_ICONS[group]} />
              {ROBOT_GROUPS[group].title}
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid={`sim-${group}`}>
              {robots.map((r) => {
                const example = starterOf(r);
                return (
                  <li
                    key={r.id}
                    data-robot={r.id}
                    className="flex h-full flex-col gap-2 rounded-lg border border-stone-800 p-4"
                  >
                    <span className="text-xs text-stone-400">
                      <span className="font-mono">{r.id}</span> ·{" "}
                      <span className="capitalize">{robotLevel(r.wave)}</span>
                    </span>
                    <span className="font-semibold text-stone-100">{r.name}</span>
                    <span className="text-sm text-stone-400">{r.starter}.</span>
                    <span className="mt-auto flex flex-wrap items-center gap-3 pt-2 text-sm">
                      {example ? (
                        <Link
                          href={sandboxHref(example)}
                          className="pixel-button px-3 py-1.5 font-medium"
                        >
                          Run in 3D<span className="sr-only">: {r.name}</span>
                        </Link>
                      ) : (
                        <span className="text-stone-400">Sandbox coming soon</span>
                      )}
                      <Link href={robotHref(r)} className="text-stone-300 hover:text-stone-100">
                        About<span className="sr-only"> {r.name}</span>
                      </Link>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
