import { readFileSync } from "node:fs";
import { AvrRunner } from "./AvrRunner";
import { loadHex } from "./hex";

/** Load a sketch compiled by scripts/build-fixtures.sh. Test-only helper. */
export function runFixture(name: string): AvrRunner {
  const hex = readFileSync(new URL(`../../test/fixtures/${name}.hex`, import.meta.url), "utf8");
  return new AvrRunner(loadHex(hex));
}

export function collectSerial(runner: AvrRunner): () => string {
  let out = "";
  runner.onSerial((t) => (out += t));
  return () => out;
}
