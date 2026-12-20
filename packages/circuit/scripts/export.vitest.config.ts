import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["scripts/export-circuit-parts.run.ts"] } });
