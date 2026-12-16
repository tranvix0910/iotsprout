import { readFileSync } from "node:fs";
import { PicoRunner, type PicoSerialPort, type Rp2040Board } from "./PicoRunner";

/** Load a Pico sketch compiled by scripts/build-fixtures.sh. Test-only helper. */
export function runPicoFixture(name: string, board: Rp2040Board = "pico"): PicoRunner {
  const url = new URL(`../../test/fixtures/${board}/${name}.bin`, import.meta.url);
  return new PicoRunner(new Uint8Array(readFileSync(url)), board);
}

export function collectPicoSerial(runner: PicoRunner, port: PicoSerialPort = "usb"): () => string {
  let out = "";
  runner.onSerial((t) => (out += t), port);
  return () => out;
}
