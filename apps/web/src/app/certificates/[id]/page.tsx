import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { getDb } from "@/db";
import { lookup } from "@/features/certificates/handlers";
import { CopyLink } from "@/features/certificates/CopyLink";
import { findCourse } from "@/features/lessons/catalog";

type Props = PageProps<"/certificates/[id]">;

async function load(params: Props["params"]) {
  await connection();
  const cert = await lookup(getDb(), (await params).id);
  const course = cert && findCourse(cert.courseSlug);
  return cert && course ? { cert, course } : undefined;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const f = await load(props.params);
  if (!f) return { title: "Certificate not found" };
  const title = `${f.cert.name} completed ${f.course.course.title}`;
  return { title, description: `IoTSprout course certificate ${f.cert.id}`, openGraph: { title } };
}

export default function CertificatePage(props: Props) {
  return (
    <>
      <SiteHeader title="Certificate" />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
        <Suspense fallback={<p className="text-stone-400">Loading the certificate…</p>}>
          <Certificate params={props.params} />
        </Suspense>
      </main>
    </>
  );
}

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });

async function Certificate({ params }: { params: Props["params"] }) {
  const f = await load(params);
  if (!f) notFound();
  const { cert, course } = f;
  return (
    <>
      <article
        className="flex flex-col items-center gap-4 rounded-xl border-2 border-sprout/60 bg-stone-900 px-8 py-12 text-center"
        data-testid="certificate"
      >
        <p className="text-sm tracking-wide text-sprout">IoTSprout certificate of completion</p>
        <p className="text-stone-300">This certifies that</p>
        <h1 className="text-3xl font-bold text-stone-50" data-testid="certificate-name">
          {cert.name}
        </h1>
        <p className="text-stone-300">finished every lesson of the course</p>
        <p className="text-2xl font-semibold text-signal">
          <Link href={`/courses/${course.course.slug}`} className="hover:underline">
            {course.course.title}
          </Link>
        </p>
        <p className="text-sm text-stone-400">
          {course.lessons.length} lessons · issued {dateFormat.format(cert.issuedAt)}
        </p>
        <p className="font-mono text-xs text-stone-400" data-testid="certificate-id">
          Certificate ID {cert.id}
        </p>
      </article>
      <div className="flex flex-wrap items-center gap-3 text-sm text-stone-400">
        <CopyLink />
        <span>Anyone with this link can check that the certificate is real.</span>
      </div>
    </>
  );
}
