import { BIPED_GAIT, biped10, bipedPoseAt, servoPulse } from "@iotsprout/robot";
import { beforeAll, it } from "vitest";
import { initPhysics } from "./rapier";
import { attitude } from "./telemetry";
import { World, jointAngle, type WorldPlugin } from "./world";
beforeAll(() => initPhysics());
const log = (...a: unknown[]) => process.stderr.write(a.join(" ") + "\n");
const P = JSON.parse(process.env.P ?? "{}");
it("tune", { timeout: 120000 }, () => {
  Object.assign(BIPED_GAIT, P);
  const plug: WorldPlugin = {
    name: "g",
    beforeStep(w) {
      bipedPoseAt(w.timeS).forEach((a, i) => w.setInput(`pca1:${i}`, servoPulse(90 + a)));
    },
  };
  const w = new World(
    biped10(),
    { version: 1, floor: { kind: "flat", size: [8, 8] } },
    { plugins: [plug] },
  );
  if (process.env.IT) w.physics.numSolverIterations = Number(process.env.IT);
  let mt = 0;
  const every = Number(process.env.E ?? 1000);
  for (let t = 0; t < Number(process.env.T ?? 15000); t += 100) {
    w.run(100);
    const p = w.chassis.translation();
    const a = attitude(w.chassis.rotation());
    if (w.timeMs > 1500) mt = Math.max(mt, Math.abs(a.pitch), Math.abs(a.roll));
    if (w.timeMs % every === 0) {
      if (process.env.J) {
        for (const id of ["l-foot", "r-foot"]) {
          const b = w.bodies.get(id)!;
          const q = attitude(b.rotation());
          log(
            "  ",
            id,
            b.translation().x.toFixed(3),
            b.translation().y.toFixed(3),
            b.translation().z.toFixed(3),
            q.pitch.toFixed(1),
            q.roll.toFixed(1),
          );
        }
        let M = 0,
          cz = 0,
          cx = 0;
        for (const b of w.bodies.values()) {
          const m = b.mass();
          const c = b.worldCom();
          M += m;
          cz += m * c.z;
          cx += m * c.x;
        }
        log("   COM", M.toFixed(3), (cx / M).toFixed(3), (cz / M).toFixed(3));
        const T = bipedPoseAt(w.timeS);
        log(
          "  ",
          w.robotSpec.joints
            .map(
              (j, i) =>
                (
                  (jointAngle(w.bodies.get(j.parent)!, w.bodies.get(j.child)!, {
                    x: j.axis[0],
                    y: j.axis[1],
                    z: j.axis[2],
                  }) *
                    180) /
                  Math.PI
                ).toFixed(0) +
                "/" +
                T[i]!.toFixed(0),
            )
            .join(" "),
        );
      }
      log(
        w.timeMs,
        p.x.toFixed(3),
        p.y.toFixed(3),
        p.z.toFixed(3),
        a.pitch.toFixed(1),
        a.roll.toFixed(1),
        a.heading.toFixed(1),
      );
    }
  }
  const p = w.chassis.translation();
  log(
    "END x",
    p.x.toFixed(3),
    "z",
    p.z.toFixed(3),
    "y",
    p.y.toFixed(3),
    "maxtilt",
    mt.toFixed(1),
    "head",
    attitude(w.chassis.rotation()).heading.toFixed(1),
  );
});
