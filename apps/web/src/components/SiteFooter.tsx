import Link from "next/link";

const LINKS = [
  { href: "/courses", label: "Courses" },
  { href: "/playground", label: "Playground" },
  { href: "/robotics", label: "Robotics" },
  { href: "/legal/privacy", label: "Privacy" },
  { href: "/legal/terms", label: "Terms" },
  { href: "/legal/third-party-notices", label: "Third-party notices" },
  { href: "https://github.com/tranvix0910/iotsprout", label: "Source on GitHub" },
];

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-stone-800 px-6 py-8 text-sm text-stone-400">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p>
          <span className="font-semibold text-stone-200">IoTSprout</span> · learn IoT by building
        </p>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-stone-100">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
