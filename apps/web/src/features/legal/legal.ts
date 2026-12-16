import { readFileSync } from "node:fs";
import { join } from "node:path";

/** content/legal, read from the repo. `next build` and `next start` run in apps/web. */
export const LEGAL_ROOT = join(process.cwd(), "../../content/legal");

export const LEGAL_PAGES = ["privacy", "terms", "third-party-notices"] as const;
export type LegalSlug = (typeof LEGAL_PAGES)[number];

export interface LegalPage {
  slug: LegalSlug;
  title: string;
  description: string;
  /** Markdown without the frontmatter and its "# Title" line (the page renders the title). */
  body: string;
}

export const isLegalSlug = (s: string): s is LegalSlug =>
  (LEGAL_PAGES as readonly string[]).includes(s);

/** Splits `key: "value"` frontmatter lines from the Markdown. Throws when title is missing. */
export function parseLegal(slug: LegalSlug, text: string): LegalPage {
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!fm) throw new Error(`content/legal/${slug}.md: missing frontmatter`);
  const meta: Record<string, string> = {};
  for (const line of fm[1]!.split("\n")) {
    const m = /^(\w+):\s*"?(.*?)"?\s*$/.exec(line);
    if (m) meta[m[1]!] = m[2]!;
  }
  if (!meta.title) throw new Error(`content/legal/${slug}.md: frontmatter needs a title`);
  const body = text
    .slice(fm[0].length)
    .replace(/^# .*\n/m, "")
    .trim();
  return { slug, title: meta.title, description: meta.description ?? "", body };
}

export const loadLegal = (slug: LegalSlug, root = LEGAL_ROOT) =>
  parseLegal(slug, readFileSync(join(/* turbopackIgnore: true */ root, `${slug}.md`), "utf8"));

/** Heading text to the anchor id the notices' links use: "License text 1" → "license-text-1". */
export const headingId = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
