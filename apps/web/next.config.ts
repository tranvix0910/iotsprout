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
    "/api/certificates": ["../../content/courses/**/*"],
    "/certificates/**": ["../../content/courses/**/*"],
    "/legal/**": ["../../content/legal/**/*"],
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(process.env) }];
  },
  cacheComponents: true,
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
