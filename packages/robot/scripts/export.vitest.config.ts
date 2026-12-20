import { defineConfig } from "vitest/config";

// Only for `pnpm models:export`: vitest loads the TypeScript catalog. The normal test run uses
// vitest's default include, which does not match *.run.ts.
export default defineConfig({ test: { include: ["scripts/export-parts.run.ts"] } });
