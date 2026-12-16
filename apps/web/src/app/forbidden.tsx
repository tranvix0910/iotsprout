import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";

export default function Forbidden() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-6 py-16">
        <h1 className="text-2xl font-bold">You do not have access to this page</h1>
        <p className="text-stone-300">
          This page is for teachers or admins. If you think you should have access, ask an admin.
        </p>
        <Link href="/" className="text-sprout hover:underline">
          Back to the start page
        </Link>
      </main>
    </>
  );
}
