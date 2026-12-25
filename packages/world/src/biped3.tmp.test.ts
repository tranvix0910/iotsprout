import { biped10, bipedLeg, servoPulse } from "@iotsprout/robot";
import { beforeAll, it } from "vitest";
import { initPhysics } from "./rapier";
import { attitude } from "./telemetry";
import { World, type WorldPlugin } from "./world";
beforeAll(() => initPhysics());
const log = (...a: unknown[]) => process.stderr.write(a.join(" ") + "\n");
it("low", () => {
  const plug: WorldPlugin = {
    name: "g",
    beforeStep(w) {
      const h = -0.01 * Math.max(0, 1 - w.timeS);
      [...bipedLeg(0, h, 0), ...bipedLeg(0, h, 0)].forEach((a, i) =>
        w.setInput(`pca1:${i}`, servoPulse(90 + a)),
      );
    },
  };
  const w = new World(
    biped10(),
    { version: 1, floor: { kind: "flat", size: [8, 8] } },
    { plugins: [plug] },
  );
  for (const t of [0, 300, 1000, 2000]) {
    w.run(t === 0 ? 1 : t - w.timeMs);
    const out: string[] = [];
    w.physics.forEachCollider((c) => {
      const p = c.parent();
      if (!p) return;
      const id = [...w.bodies].find(([, b]) => b.handle === p.handle)?.[0];
      if (!id?.includes("foot") && id !== "torso") return;
      const tr = c.translation();
      out.push(`${id}:${c.shape.type}@${tr.x.toFixed(3)},${tr.y.toFixed(3)}`);
    });
    const a = attitude(w.chassis.rotation());
    log(
      w.timeMs,
      "pitch",
      a.pitch.toFixed(1),
      "torso",
      w.chassis.translation().x.toFixed(3),
      out.join(" "),
    );
  }
});
