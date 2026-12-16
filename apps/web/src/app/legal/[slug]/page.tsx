import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { LEGAL_PAGES, isLegalSlug, loadLegal } from "@/features/legal/legal";
import { LegalMarkdown } from "@/features/legal/LegalMarkdown";

export function generateStaticParams() {
  return LEGAL_PAGES.map((slug) => ({ slug }));
}

export async function generateMetadata(props: PageProps<"/legal/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  if (!isLegalSlug(slug)) return {};
  const page = loadLegal(slug);
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: `/legal/${slug}` },
  };
}

export default function LegalPage(props: PageProps<"/legal/[slug]">) {
  return (
    <Suspense fallback={<SiteHeader />}>
      <Legal params={props.params} />
    </Suspense>
  );
}

async function Legal({ params }: { params: PageProps<"/legal/[slug]">["params"] }) {
  const { slug } = await params;
  if (!isLegalSlug(slug)) notFound();
  const page = loadLegal(slug);
  return (
    <>
      <SiteHeader title={page.title} />
      <main className="mx-auto w-full max-w-3xl px-6 py-10">
        <h1 className="text-3xl font-bold text-stone-50">{page.title}</h1>
        <LegalMarkdown>{page.body}</LegalMarkdown>
      </main>
      <SiteFooter />
    </>
  );
}
