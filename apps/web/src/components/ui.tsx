import type { ReactNode } from "react";

export const button =
  "rounded-md border border-stone-600 px-3 py-1 font-medium hover:border-stone-400 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none";
export const primary = `${button} border-sprout bg-sprout text-ink hover:bg-sprout-deep`;
export const input =
  "rounded-md border border-stone-600 bg-stone-900 px-2 py-1 text-stone-100 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none";

export function Page({
  title,
  children,
  wide,
}: {
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <main
      className={`mx-auto flex w-full ${wide ? "max-w-5xl" : "max-w-3xl"} flex-col gap-6 px-6 py-10`}
    >
      <h1 className="text-2xl font-bold">{title}</h1>
      {children}
    </main>
  );
}

export function AccountsOff() {
  return (
    <p role="status" className="text-signal">
      Accounts are not configured on this server, so this page is not available.
    </p>
  );
}

export const fmtDate = (d: Date | string | null | undefined) =>
  d ? new Date(d).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "";
