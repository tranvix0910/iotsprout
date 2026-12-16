import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lessons are read from the repo's content folder at build time and by /api/progress.
  outputFileTracingIncludes: {
    "/courses/**": ["../../content/courses/**/*"],
    "/api/progress": ["../../content/courses/**/*"],
    "/api/certificates": ["../../content/courses/**/*"],
    "/certificates/**": ["../../content/courses/**/*"],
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
