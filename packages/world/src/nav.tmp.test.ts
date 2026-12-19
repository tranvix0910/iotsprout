import { it } from "vitest";
import { initPhysics } from "./rapier";
import { World } from "./world";
import { headingOf } from "./math";
import { attitude } from "./telemetry";
import { marsTerrain } from "./sandboxes";
import { rockerBogie, gpsRover } from "@iotsprout/robot";
const log = (s: string) => process.stderr.write(s + "\n");
it("mars", { timeout: 60000 }, async () => {
  await initPhysics();
  for (const [name, make] of [["rover", rockerBogie], ["car", gpsRover]] as const) {
   for (const seed of [7, 3]) {
    const t0 = performance.now();
    const w = new World(make(), marsTerrain({ seed }));
    w.setInput("l298n1:A", 0.8); w.setInput("l298n1:B", 0.8);
    let maxTilt = 0, minWheel = 99;
    for (let i = 0; i < 6000; i++) { w.step(); if (i % 1000 === 999) { const p = w.chassis.translation(); log(`  ${name} t ${(i+1)/1000} x ${p.x.toFixed(2)} z ${p.z.toFixed(2)} y ${p.y.toFixed(3)}`); } const a = attitude(w.chassis.rotation()); maxTilt = Math.max(maxTilt, Math.abs(a.pitch), Math.abs(a.roll)); }
    const t = w.chassis.translation();
    log(`${name} seed ${seed} x ${t.x.toFixed(2)} z ${t.z.toFixed(2)} y ${t.y.toFixed(3)} hdg ${headingOf(w.chassis.rotation()).toFixed(1)} maxTilt ${maxTilt.toFixed(1)} ms ${(performance.now()-t0).toFixed(0)}`);
    w.free();
   }
  }
});
