import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lessons are read from the repo's content folder at build time and by /api/progress.
  outputFileTracingIncludes: {
    "/courses/**": ["../../content/courses/**/*"],
    "/api/progress": ["../../content/courses/**/*"],
    "/api/quiz": ["../../content/courses/**/*"],
    "/api/search": ["../../content/courses/**/*"],
    "/api/classes/**": ["../../content/courses/**/*"],
    "/api/me/**": ["../../content/courses/**/*"],
    "/api/assignments/**": ["../../content/courses/**/*"],
    "/api/submissions/**": ["../../content/courses/**/*"],
    "/search": ["../../content/courses/**/*"],
    "/u/**": ["../../content/courses/**/*"],
    "/teach/**": ["../../content/courses/**/*"],
    "/admin/**": ["../../content/courses/**/*"],
    "/dashboard": ["../../content/courses/**/*"],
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
