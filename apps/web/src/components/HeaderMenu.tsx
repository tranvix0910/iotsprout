"use client";
import { useId, type ReactNode } from "react";

/**
 * A header button and the menu it opens: a native popover, so Escape and a click outside close
 * it. The id is per instance because Next keeps the previous page, header included, in the DOM.
 */
export function HeaderMenu({
  button,
  className = "",
  children,
}: {
  button: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        className={`flex min-w-0 items-center gap-1 rounded-md border border-stone-700 px-2 py-0.5 text-stone-300 hover:border-stone-400 hover:text-stone-100 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none ${className}`}
      >
        {button}
      </button>
      <div
        id={id}
        popover="auto"
        className={`absolute inset-auto top-11 right-4 m-0 min-w-48 rounded-lg border border-stone-700 bg-stone-900 p-2 text-sm text-stone-100 shadow-xl ${className}`}
      >
        {children}
      </div>
    </>
  );
}
