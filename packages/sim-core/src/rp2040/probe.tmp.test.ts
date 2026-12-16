import { readFileSync } from "node:fs";
import { it } from "vitest";
import { PicoRunner } from "./PicoRunner";
for (const f of ["rp2040_rp2040_rpipicow", "picow_wifi"])
  it(f, { timeout: 60000 }, () => {
    const r = new PicoRunner(new Uint8Array(readFileSync(`/tmp/t3/fw/${f}.bin`)));
    r.chip.adc.channelValues[3] = 2048;
    let s = ""; r.onSerial((t) => (s += t));
    const pins: string[] = [];
    r.onPin((p, h) => pins.push(`${p}=${+h}@${r.millis.toFixed(0)}`));
    r.runFor(2100);
    console.log(f, r.halted, JSON.stringify(s), pins.filter(p=>p.startsWith("GP25=")).slice(0, 8));
  });
