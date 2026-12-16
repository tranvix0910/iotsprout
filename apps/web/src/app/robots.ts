import type { MetadataRoute } from "next";
import { SITE_URL, indexable } from "@/features/site/config";

export default function robots(): MetadataRoute.Robots {
  if (!indexable) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/projects", "/dashboard", "/signin"],
    },
    sitemap: new URL("/sitemap.xml", SITE_URL).toString(),
  };
}
