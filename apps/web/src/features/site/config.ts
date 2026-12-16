/**
 * Public site settings, read at `next build` (pages, sitemap and images are prerendered).
 * SITE_URL is the public origin; previews set DEPLOY_ENV=preview so search engines skip them.
 */
export const SITE_URL = new URL(
  process.env.SITE_URL ?? process.env.AUTH_URL ?? "http://localhost:3000",
);
export const SITE_NAME = "IoTSprout";
export const SITE_DESCRIPTION =
  "Learn IoT step by step: wire a circuit, write the code, and run an Arduino simulation right in your browser.";
export const indexable = process.env.DEPLOY_ENV !== "preview";
