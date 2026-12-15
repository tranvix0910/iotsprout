import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = { title: "Check your email" };

export default function CheckEmailPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-6 py-16">
        <h1 className="text-2xl font-bold">Check your email</h1>
        <p className="text-stone-300">
          We sent you a sign-in link. Open it in this browser to finish signing in. It works once
          and expires in 10 minutes.
        </p>
      </main>
    </>
  );
}
