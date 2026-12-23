import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getSessionUser } from "@/auth";
import { signOutAction } from "@/features/auth/actions";
import { QuickSearch } from "@/features/search/QuickSearch";

/**
 * The top bar: brand, page title and the account menu (which streams in per request). On a
 * narrow screen the links wrap onto more lines and the page title is hidden, so nothing runs
 * off the right edge.
 */
export function SiteHeader({ title }: { title?: string }) {
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-stone-800 px-4 py-2">
      <Link href="/" className="font-semibold text-sprout">
        IoTSprout
      </Link>
      {/* Not a heading: every page has its own h1, so the outline has one top-level heading. */}
      {title && <p className="hidden text-sm text-stone-300 sm:block">{title}</p>}
      <nav
        aria-label="Account"
        className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm"
      >
        <Link href="/courses" className="text-stone-300 hover:text-stone-100">
          Courses
        </Link>
        <Link href="/playground" className="text-stone-300 hover:text-stone-100">
          Playground
        </Link>
        <Link href="/robotics" className="text-stone-300 hover:text-stone-100">
          Robotics
        </Link>
        <Link href="/dashboard" className="text-stone-300 hover:text-stone-100">
          Dashboard
        </Link>
        <QuickSearch />
        <Suspense fallback={null}>
          <AccountMenu />
        </Suspense>
      </nav>
    </header>
  );
}

async function AccountMenu() {
  await connection(); // read the environment at request time, not at build time
  const user = await getSessionUser();
  if (!user)
    return (
      <Link href="/signin" className="text-stone-300 hover:text-stone-100">
        Sign in
      </Link>
    );
  return (
    <>
      <Link href="/classes" className="text-stone-300 hover:text-stone-100">
        My classes
      </Link>
      <Link href="/projects" className="text-stone-300 hover:text-stone-100">
        My projects
      </Link>
      {user.role !== "learner" && (
        <Link href="/teach" className="text-stone-300 hover:text-stone-100">
          Teach
        </Link>
      )}
      {user.role === "admin" && (
        <Link href="/admin" className="text-stone-300 hover:text-stone-100">
          Admin
        </Link>
      )}
      <Link href="/settings" className="text-stone-300 hover:text-stone-100">
        Settings
      </Link>
      <span className="max-w-48 truncate text-stone-400" data-testid="account-email">
        {user.email ?? user.name}
      </span>
      <form action={signOutAction}>
        <button type="submit" className="text-stone-300 hover:text-stone-100">
          Sign out
        </button>
      </form>
    </>
  );
}
