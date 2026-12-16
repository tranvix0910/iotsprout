import type { MetadataRoute } from "next";
import { LEGAL_PAGES } from "@/features/legal/legal";
import { catalog } from "@/features/lessons/catalog";
import { sitePaths } from "@/features/site/sitemap";
import { SITE_URL } from "@/features/site/config";

export default function sitemap(): MetadataRoute.Sitemap {
  return sitePaths(catalog(), LEGAL_PAGES).map((path) => ({
    url: new URL(path, SITE_URL).toString(),
  }));
}
