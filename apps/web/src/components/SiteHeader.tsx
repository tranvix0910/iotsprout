import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getSessionUser } from "@/auth";
import { signOutAction } from "@/features/auth/actions";
import { QuickSearch } from "@/features/search/QuickSearch";
import { HeaderMenu } from "./HeaderMenu";
import { LinkList, NavLinks, type NavItem } from "./NavLinks";
import { PixelIcon } from "./pixel";

const MAIN: NavItem[] = [
  { href: "/courses", label: "Courses" },
  { href: "/playground", label: "Playground" },
  { href: "/robotics", label: "Robotics" },
  { href: "/dashboard", label: "Dashboard" },
];

/**
 * The top bar: brand, page title, the main sections (in a menu on a phone), search and the
 * account menu, which streams in per request.
 */
export function SiteHeader({ title }: { title?: string }) {
  return (
    <header className="flex items-center gap-x-3 border-b border-stone-800 px-4 py-2 text-sm">
      <Link href="/" className="flex items-center gap-2 text-base font-semibold text-sprout">
        <PixelIcon name="sprout" />
        IoTSprout
      </Link>
      {/* Not a heading: every page has its own h1, so the outline has one top-level heading. */}
      {title && !MAIN.some((l) => l.label === title) && (
        <p className="hidden truncate text-stone-300 lg:block">{title}</p>
      )}
      <nav aria-label="Main" className="ml-auto hidden items-center gap-x-1 md:flex">
        <Links items={MAIN} />
      </nav>
      <div className="ml-auto flex min-w-0 items-center gap-x-2 md:ml-0">
        <QuickSearch />
        <Suspense fallback={null}>
          <AccountMenu />
        </Suspense>
        <HeaderMenu button="Menu" className="md:hidden">
          <nav aria-label="Main" className="flex flex-col gap-1">
            <Links items={MAIN} />
          </nav>
        </HeaderMenu>
      </div>
    </header>
  );
}

const Links = ({ items }: { items: NavItem[] }) => (
  <Suspense fallback={<LinkList items={items} />}>
    <NavLinks items={items} />
  </Suspense>
);

async function AccountMenu() {
  await connection(); // read the environment at request time, not at build time
  const user = await getSessionUser();
  if (!user)
    return (
      <Link
        href="/signin"
        className="shrink-0 rounded-md px-2 py-1 text-stone-300 hover:text-stone-100 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
      >
        Sign in
      </Link>
    );
  const items: NavItem[] = [
    { href: "/classes", label: "My classes" },
    { href: "/projects", label: "My projects" },
    ...(user.role !== "learner" ? [{ href: "/teach", label: "Teach" }] : []),
    ...(user.role === "admin" ? [{ href: "/admin", label: "Admin" }] : []),
    { href: "/settings", label: "Settings" },
  ];
  return (
    <HeaderMenu
      button={
        <>
          <span className="sr-only">Account menu for</span>
          <span className="max-w-24 truncate sm:max-w-48" data-testid="account-email">
            {user.email ?? user.name}
          </span>
          <span aria-hidden>▾</span>
        </>
      }
    >
      <nav aria-label="Account" className="flex flex-col gap-1">
        <Links items={items} />
      </nav>
      <form action={signOutAction} className="mt-1 border-t border-stone-700 pt-1">
        <button
          type="submit"
          className="w-full rounded-md px-2 py-1 text-left text-stone-300 hover:text-stone-100 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
        >
          Sign out
        </button>
      </form>
    </HeaderMenu>
  );
}
