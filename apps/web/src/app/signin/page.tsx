import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { currentAuthStatus, getSessionUser } from "@/auth";
import { SiteHeader } from "@/components/SiteHeader";
import { signInWith } from "@/features/auth/actions";
import { safeCallback, signInError } from "@/features/auth/callback";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default function SignInPage(props: PageProps<"/signin">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-6 py-16">
        <div className="flex flex-col gap-6 rounded-xl border border-stone-800 bg-stone-900/60 p-6 shadow-lg sm:p-8">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold">Sign in</h1>
            <p className="text-sm text-stone-400">Sign in to save your projects and share them.</p>
          </div>
          <Suspense fallback={<p className="text-stone-400">Loading…</p>}>
            <Methods searchParams={props.searchParams} />
          </Suspense>
        </div>
      </main>
    </>
  );
}

async function Methods({ searchParams }: { searchParams: PageProps<"/signin">["searchParams"] }) {
  await connection();
  const params = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const callbackUrl = safeCallback(first(params.callbackUrl));
  const error = signInError(first(params.error));
  const status = currentAuthStatus();
  if (status.enabled && (await getSessionUser())) redirect(callbackUrl);

  const off = status.providers.filter((p) => !p.configured);
  const ready = status.enabled ? status.providers.filter((p) => p.configured) : [];
  return (
    <div className="flex flex-col gap-6">
      {error && (
        <p
          role="alert"
          className="rounded-md border border-red-400/50 bg-red-400/10 p-3 text-red-300"
        >
          {error}
        </p>
      )}
      {!status.enabled && (
        <p
          role="status"
          className="rounded-md border border-sprout/40 bg-sprout/10 p-3 text-signal"
        >
          Accounts are not configured on this server
          {dev && status.missing.length > 0 && <> (missing {status.missing.join(", ")})</>}. You can
          still use the playground; export your project to keep it.
        </p>
      )}
      {ready
        .filter((p) => p.id !== "email")
        .map((p) => (
          <form key={p.id} action={signInWith.bind(null, p.id)}>
            <input type="hidden" name="callbackUrl" value={callbackUrl} />
            <button type="submit" className={`${button} w-full`}>
              Continue with {p.name}
            </button>
          </form>
        ))}
      {ready.some((p) => p.id === "email") && (
        <form action={signInWith.bind(null, "email")} className="flex flex-col gap-2">
          <input type="hidden" name="callbackUrl" value={callbackUrl} />
          <label htmlFor="email" className="text-sm text-stone-300">
            Email address
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            className="rounded-md border border-stone-600 bg-stone-950 px-3 py-2 text-stone-100 placeholder:text-stone-500 focus-visible:border-sprout focus-visible:ring-2 focus-visible:ring-sprout/40 focus-visible:outline-none"
          />
          <button type="submit" className={`${button} bg-sprout text-ink hover:bg-sprout-deep`}>
            Email me a sign-in link
          </button>
        </form>
      )}
      {off.length > 0 && (
        <section
          aria-labelledby="off-h"
          className="border-t border-stone-800 pt-4 text-xs text-stone-500"
        >
          <h2 id="off-h" className="font-medium text-stone-400">
            Not available on this server
          </h2>
          <ul className="mt-1 flex flex-col gap-0.5" data-testid="unconfigured">
            {off.map((p) => (
              <li key={p.id}>
                {p.name}
                {/* Env var names help a developer; visitors only need the provider name. */}
                {dev && <> (set {p.missing.join(" and ")})</>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const dev = process.env.NODE_ENV === "development";

const button =
  "rounded-md border border-stone-600 px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none";
