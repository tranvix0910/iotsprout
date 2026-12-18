import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));

/** Every local file a module imports, transitively (relative imports only). */
function localImports(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  const src = readFileSync(file, "utf8");
  for (const m of src.matchAll(/from\s+"(\.[^"]+)"/g)) {
    const base = join(dirname(file), m[1]!);
    const next = [`${base}.ts`, join(base, "index.ts")].find((f) => {
      try {
        readFileSync(f);
        return true;
      } catch {
        return false;
      }
    });
    if (next) localImports(next, seen);
  }
  return seen;
}

describe("@iotsprout/world/spec", () => {
  it("does not load Rapier, so project pages and API routes stay light", () => {
    for (const f of localImports(join(here, "spec.ts"))) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/@dimforge\/rapier/);
    }
  });
});
