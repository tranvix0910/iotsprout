import { BIPED_GAIT, biped10, bipedLeg, servoPulse } from "@iotsprout/robot";
import { beforeAll, it } from "vitest";
import { initPhysics } from "./rapier";
import { attitude } from "./telemetry";
import { World, jointAngle, type WorldPlugin } from "./world";
beforeAll(() => initPhysics());
const log = (...a: unknown[]) => process.stderr.write(a.join(" ") + "\n");
it("one foot", { timeout: 60000 }, () => {
  BIPED_GAIT.height = 0.1;
  for (const [R, L] of [
    [22, 0.03],
    [26, 0.03],
    [30, 0.03],
    [26, 0.04],
  ]) {
    const r = (t: number) => R * Math.min(1, Math.max(0, t - 1.5));
    const lift = (t: number) => L * Math.min(1, Math.max(0, t - 3));
    const h = (t: number) => -0.02 * Math.max(0, 1 - t);
    const plug: WorldPlugin = {
      name: "g",
      beforeStep(w) {
        const t = w.timeS;
        [...bipedLeg(0, h(t) + lift(t), r(t)), ...bipedLeg(0, h(t), r(t))].forEach((a, i) =>
          w.setInput(`pca1:${i}`, servoPulse(90 + a)),
        );
      },
    };
    const w = new World(
      biped10(),
      { version: 1, floor: { kind: "flat", size: [8, 8] } },
      { plugins: [plug] },
    );
    const out: string[] = [];
    for (let k = 0; k < 30; k++) {
      w.run(k < 10 ? 300 : 100);
      const a = attitude(w.chassis.rotation());
      let M = 0,
        cz = 0;
      for (const b of w.bodies.values()) {
        M += b.mass();
        cz += b.mass() * b.worldCom().z;
      }
      out.push(
        `${w.timeMs}:${((cz / M) * 1000).toFixed(0)}/${a.roll.toFixed(1)}/lf${(w.bodies.get("l-foot")!.translation().y * 1000).toFixed(0)}/rf${(w.bodies.get("r-foot")!.translation().y * 1000).toFixed(0)},${(w.bodies.get("r-foot")!.translation().z * 1000).toFixed(0)}`,
      );
    }
    if (0)
      log(
        w.robotSpec.joints
          .map(
            (j, i) =>
              j.id +
              " " +
              (
                (jointAngle(w.bodies.get(j.parent)!, w.bodies.get(j.child)!, {
                  x: j.axis[0],
                  y: j.axis[1],
                  z: j.axis[2],
                }) *
                  180) /
                Math.PI
              ).toFixed(1) +
              "/" +
              T[i]!.toFixed(1),
          )
          .join("\n"),
      );
    log(
      "R",
      R,
      "lf",
      w.bodies.get("l-foot")!.translation().y.toFixed(3),
      "rf",
      w.bodies.get("r-foot")!.translation().z.toFixed(3),
      out.filter((_, i) => i % 4 == 3).join(" "),
    );
    w.free();
  }
});
