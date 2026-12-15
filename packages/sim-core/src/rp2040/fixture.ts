import { readFileSync } from "node:fs";
import { PicoRunner, type PicoSerialPort } from "./PicoRunner";

/** Load a Pico sketch compiled by scripts/build-fixtures.sh. Test-only helper. */
export function runPicoFixture(name: string): PicoRunner {
  const url = new URL(`../../test/fixtures/pico/${name}.bin`, import.meta.url);
  return new PicoRunner(new Uint8Array(readFileSync(url)));
}

export function collectPicoSerial(runner: PicoRunner, port: PicoSerialPort = "usb"): () => string {
  let out = "";
  runner.onSerial((t) => (out += t), port);
  return () => out;
}
