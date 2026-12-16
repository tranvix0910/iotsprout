import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";

/** Every unknown URL and every notFound() (missing lessons, hidden profiles). */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-6 py-16">
        <h1 className="text-2xl font-bold">Page not found</h1>
        <p className="text-stone-300">
          There is nothing at this address. It may have been moved, made private, or never existed.
        </p>
        <div className="flex gap-4">
          <Link href="/" className="text-sprout hover:underline">
            Back to the start page
          </Link>
          <Link href="/courses" className="text-sprout hover:underline">
            Browse courses
          </Link>
        </div>
      </main>
    </>
  );
}
