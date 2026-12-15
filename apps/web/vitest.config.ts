import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vitest/config";

/** Loads .hex firmware as text, like the turbopack "*.hex" rule in next.config.ts. */
const hexAsText: Plugin = {
  name: "hex-as-text",
  load(id) {
    if (id.endsWith(".hex")) return `export default ${JSON.stringify(readFileSync(id, "utf8"))};`;
  },
};

export default defineConfig({
  plugins: [hexAsText],
  test: { include: ["src/**/*.test.ts"] },
});
