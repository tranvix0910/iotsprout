"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavItem {
  href: string;
  label: string;
}

/** Links that mark the section the visitor is in. Inside a popover menu, a click closes it. */
export function NavLinks({ items }: { items: readonly NavItem[] }) {
  return <LinkList items={items} path={usePathname()} />;
}

/** The same links with no section marked, shown while the address is still unknown. */
export function LinkList({ items, path = "" }: { items: readonly NavItem[]; path?: string }) {
  return items.map(({ href, label }) => {
    const here = path === href || path.startsWith(`${href}/`);
    return (
      <Link
        key={href}
        href={href}
        aria-current={path === href ? "page" : here ? "true" : undefined}
        onClick={(e) => e.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover()}
        className={`rounded-md px-2 py-1 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none ${here ? "bg-stone-800 text-stone-50" : "text-stone-300 hover:text-stone-100"}`}
      >
        {label}
      </Link>
    );
  });
}
