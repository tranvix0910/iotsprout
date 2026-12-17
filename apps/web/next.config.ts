import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import { securityHeaders } from "./src/features/site/security";

const nextConfig: NextConfig = {
  // A self-contained server for the production image (apps/web/Dockerfile).
  output: "standalone",
  // The monorepo root, so the standalone build includes the workspace packages and content.
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  // Lessons and legal pages are read from the repo's content folder at build time and by
  // /api/progress.
  outputFileTracingIncludes: {
    "/courses/**": ["../../content/courses/**/*"],
    "/api/progress": ["../../content/courses/**/*"],
    "/api/search": ["../../content/courses/**/*"],
    "/api/classes/**": ["../../content/courses/**/*"],
    "/api/me/**": ["../../content/courses/**/*"],
    "/api/assignments/**": ["../../content/courses/**/*"],
    "/api/submissions/**": ["../../content/courses/**/*"],
    "/search": ["../../content/courses/**/*"],
    "/u/**": ["../../content/courses/**/*"],
    "/teach/**": ["../../content/courses/**/*"],
    "/admin/**": ["../../content/courses/**/*"],
    "/classes": ["../../content/courses/**/*"],
    "/api/certificates": ["../../content/courses/**/*"],
    "/certificates/**": ["../../content/courses/**/*"],
    "/legal/**": ["../../content/legal/**/*"],
  },
  poweredByHeader: false,
  // The dev badge sits bottom-left by default, on top of the lesson panel's Back button.
  devIndicators: { position: "top-right" },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(process.env) }];
  },
  cacheComponents: true,
  // forbidden() for admin and teacher pages (403 instead of a page).
  experimental: { authInterrupts: true },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
