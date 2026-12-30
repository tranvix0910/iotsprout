import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { PixelIcon } from "@/components/pixel";
import { SiteHeader } from "@/components/SiteHeader";
import {
  GROUP_ICONS,
  ROBOT_GROUPS,
  robotHref,
  robotLevel,
  robotsByGroup,
} from "@/features/robot/site";

export const metadata: Metadata = {
  title: "Robot catalog",
  description:
    "Every robot type you can build and simulate: wheeled robots, self-driving behaviours, legged robots, arms, drones, boats and special robots.",
  alternates: { canonical: "/robotics/catalog" },
};

export default function RobotCatalogPage() {
  return (
    <>
      <SiteHeader title="Robot catalog" />
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 py-10">
        <nav aria-label="Breadcrumb" className="text-sm text-stone-400">
          <Link href="/robotics" className="hover:text-stone-200">
            Robotics
          </Link>
        </nav>
        <h1 className="-mt-6 text-3xl font-bold">Robot catalog</h1>
        <nav aria-label="Groups" className="-mt-4 flex flex-wrap gap-2 text-sm">
          {robotsByGroup().map(({ group }) => (
            <a
              key={group}
              href={`#group-${group}`}
              className="rounded-full border border-stone-700 px-2.5 py-0.5 text-stone-300 hover:border-sprout"
            >
              {ROBOT_GROUPS[group].title}
            </a>
          ))}
        </nav>
        {robotsByGroup().map(({ group, robots }) => (
          <section
            key={group}
            id={`group-${group}`}
            aria-labelledby={`h-${group}`}
            className="flex flex-col gap-3"
          >
            <h2 id={`h-${group}`} className="flex items-center gap-3 text-2xl font-semibold">
              <PixelIcon name={GROUP_ICONS[group]} />
              {ROBOT_GROUPS[group].title}
            </h2>
            <p className="text-stone-400">{ROBOT_GROUPS[group].blurb}</p>
            <ul
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
              data-testid={`catalog-${group}`}
            >
              {robots.map((r) => (
                <li key={r.id}>
                  <Link
                    href={robotHref(r)}
                    className="flex h-full flex-col gap-1 rounded-lg border border-stone-800 p-4 hover:border-sprout"
                  >
                    <span className="text-xs text-stone-400">
                      <span className="font-mono">{r.id}</span> ·{" "}
                      <span className="capitalize">{robotLevel(r.wave)}</span>
                    </span>
                    <span className="font-semibold text-stone-100">{r.name}</span>
                    <span className="text-sm text-stone-400">{r.summary}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
