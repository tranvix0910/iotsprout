import { cameraPlugin } from "@iotsprout/world";
import {
  Checkpoint,
  describeCheckpoint,
  isWorldRule,
  modelBindings,
  type Checkpoints,
  type Project,
} from "@iotsprout/circuit";
import { MECH_PARTS, parseRobotSpec } from "@iotsprout/robot";
import {
  AvrRunner,
  NETWORK_MODULE_ADDRESS,
  attachModel,
  partDevice,
  type Engine,
  type ModelRunner,
  type NetworkModule,
} from "@iotsprout/sim-core";
import {
  actuatorBridge,
  attitude,
  distanceToLine,
  distanceToPolyline,
  inGoal,
  initPhysics,
  jointAngle,
  linePoints,
  rotate,
  SANDBOXES,
  sensorPlugin,
  World,
  type InputEvent,
  type WorldPlugin,
  type WorldSpecInput,
} from "@iotsprout/world";
import type { RuleResult, Sandbox, WorldRule } from "./grade";

/*
 * World rules (T15.12): the robot in its 3D sandbox, graded headless. The sketch, the device
 * models (L298N, HC-SR04...), the actuator and sensor bridges and the Rapier world run in
 * lockstep 1 ms at a time, exactly as in the robot worker, so a run graded here is the run
 * the learner saw. Each rule gets a probe that watches the world after every step and gives
 * its verdict at the end.
 *
 * Known limits: the board is an Uno (the grader's AvrRunner); geometric probes (followLine,
 * pathError, drawingMatches) sample every 10 ms (5 ms for the pen; a `tool` uses its own
 * marks, a point every half mark width), so a robot crossing a
 * line or a gate faster than ~1 m per 10 ms is missed only by followLine; noCollision counts
 * contacts within 1 mm, so resting against a wall at the start counts unless `fromMs` skips
 * it; servoAngle reads the joint's geometric angle, not the servo's set point.
 */

/** Loads the Rapier WASM once; await it before grading world rules. */
export const prepareWorld = initPhysics;

const SAMPLE_MS = 10;
const PEN_MS = 5;
/** A boat tilted past this has capsized. */
const CAPSIZE_DEG = 75;

type Result = { passed: boolean; reason: string; value?: number };
const ok = (reason: string, value?: number): Result =>
  value === undefined ? { passed: true, reason } : { passed: true, reason, value };
const fail = (reason: string): Result => ({ passed: false, reason });
const s = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const cm = (m: number) => `${(m * 100).toFixed(1)} cm`;
const deg = (d: number) => `${d.toFixed(1)}°`;

interface Probe {
  step(w: World): void;
  result(w: World): Result;
}

/** The robot's chassis on the floor, [x, z], and its height. */
function chassis(w: World) {
  const t = w.chassis.translation();
  return { x: t.x, y: t.y, z: t.z };
}

/** A point given in the robot frame ([x, z], at the chassis height) in world coordinates. */
function robotPoint(w: World, [px, pz]: [number, number]): [number, number] {
  const t = w.chassis.translation();
  const p = rotate(w.chassis.rotation(), { x: px, y: 0, z: pz });
  return [t.x + p.x, t.z + p.z];
}

/** Total floor distance travelled, from samples of the chassis. */
function odometer() {
  let last: [number, number] | undefined;
  let total = 0;
  return {
    add(x: number, z: number) {
      if (last) total += Math.hypot(x - last[0], z - last[1]);
      last = [x, z];
    },
    get total() {
      return total;
    },
  };
}

function zoneProbe(
  w: World,
  zone: string,
  check: (first: number | undefined, inside: boolean) => Result,
): Probe {
  const goal = w.spec.goals.find((g) => g.id === zone);
  let first: number | undefined;
  let inside = false;
  return {
    step(w) {
      if (!goal) return;
      const c = chassis(w);
      inside = inGoal(goal, c.x, c.z);
      if (inside && first === undefined) first = w.steps;
    },
    result: () => (goal ? check(first, inside) : fail(`The sandbox has no goal zone "${zone}".`)),
  };
}

/** The world of robot `n` in a several-robot sandbox (T15.27): 0 is the host. */
function robotWorld(w: World, n: number): World | undefined {
  return n === 0 ? w : w.guests[n - 1];
}

function probeFor(rule: WorldRule, host: World): Probe {
  const n = "robot" in rule ? rule.robot : 0;
  const w = robotWorld(host, n);
  if (!w) {
    const missing = fail(`The sandbox has no robot ${n}.`);
    return { step() {}, result: () => missing };
  }
  if (n === 0) return probeOne(rule, w);
  // Rules about another robot watch that robot's world, stepped by the host.
  const p = probeOne(rule, w);
  return { step: () => p.step(w), result: () => p.result(w) };
}

type P3 = { x: number; y: number; z: number };

/** Whether the chassis moving from `a` to `b` went through gate `g`'s opening (either way). */
function crosses(g: World["spec"]["gates"][number], a: P3, b: P3): boolean {
  const h = (g.heading * Math.PI) / 180;
  const along = (p: P3) => (p.x - g.center[0]) * Math.cos(h) - (p.z - g.center[1]) * Math.sin(h);
  const a0 = along(a),
    a1 = along(b);
  if (a0 === a1 || Math.sign(a0) === Math.sign(a1)) return false;
  const f = a0 / (a0 - a1);
  const x = a.x + f * (b.x - a.x),
    y = a.y + f * (b.y - a.y),
    z = a.z + f * (b.z - a.z);
  const side = (x - g.center[0]) * Math.sin(h) + (z - g.center[1]) * Math.cos(h);
  return Math.abs(side) <= g.width / 2 && y >= g.elevation && y <= g.elevation + g.height;
}

function probeOne(rule: WorldRule, w: World): Probe {
  switch (rule.type) {
    case "reachZone":
      return zoneProbe(w, rule.zone, (first, inside) => {
        if (first === undefined) return fail(`The robot never reached zone "${rule.zone}".`);
        if (rule.stay && !inside)
          return fail(`The robot reached "${rule.zone}" at ${s(first)} but did not stay there.`);
        return ok(`The robot reached "${rule.zone}" at ${s(first)}.`);
      });

    case "withinTime":
      return zoneProbe(w, rule.zone, (first) => {
        if (first === undefined)
          return fail(`The robot never reached zone "${rule.zone}" within the run.`);
        if (first > rule.maxMs)
          return fail(
            `The robot reached "${rule.zone}" at ${s(first)}, later than ${s(rule.maxMs)}. Drive faster or take a shorter way.`,
          );
        if (first < rule.minMs)
          return fail(`The robot reached "${rule.zone}" at ${s(first)}, before ${s(rule.minMs)}.`);
        return ok(`The robot reached "${rule.zone}" at ${s(first)}.`);
      });

    case "noCollision": {
      let hit: { t: number; x: number; z: number } | undefined;
      const own = new Set(w.robotBodies.map((b) => b.handle));
      return {
        step(w) {
          if (hit || w.steps < (rule.fromMs ?? 0)) return;
          for (const body of w.robotBodies)
            for (let i = 0; i < body.numColliders() && !hit; i++) {
              const mine = body.collider(i);
              if (mine.isSensor()) continue;
              w.physics.contactPairsWith(mine, (other) => {
                if (hit || other.isSensor() || w.ground.has(other.handle)) return;
                const parent = other.parent();
                if (parent && own.has(parent.handle)) return;
                if (!rule.movables && parent?.isDynamic()) return;
                w.physics.contactPair(mine, other, (m) => {
                  for (let k = 0; k < m.numContacts(); k++)
                    if (m.contactDist(k) <= 0.001) {
                      const c = chassis(w);
                      hit = { t: w.steps, x: c.x, z: c.z };
                      return;
                    }
                });
              });
            }
        },
        result: () =>
          hit
            ? fail(
                `The robot hit something at ${s(hit.t)} (at x ${hit.x.toFixed(2)} m, z ${hit.z.toFixed(2)} m). Slow down or turn earlier.`,
              )
            : ok("The robot never touched a wall or an obstacle."),
      };
    }

    case "followLine": {
      let on = 0,
        total = 0;
      const odo = odometer();
      return {
        step(w) {
          if (w.steps % SAMPLE_MS || w.steps < (rule.fromMs ?? 0)) return;
          const [x, z] = robotPoint(w, rule.point);
          const c = chassis(w);
          odo.add(c.x, c.z);
          total++;
          if (distanceToLine(w.spec, x, z) <= rule.tolerance) on++;
        },
        result(w) {
          if (!w.spec.floor.lines.length) return fail("The sandbox has no line to follow.");
          const share = total ? on / total : 0;
          const pct = `${Math.round(share * 100)}%`;
          if (odo.total < rule.minDistance)
            return fail(
              `The robot moved only ${cm(odo.total)} (needs ${cm(rule.minDistance)}). Is it driving?`,
            );
          return share >= rule.minShare
            ? ok(`The robot was on the line ${pct} of the time over ${odo.total.toFixed(2)} m.`)
            : fail(
                `The robot was on the line only ${pct} of the time (needs ${Math.round(rule.minShare * 100)}%). Check which sensor turns which way.`,
              );
        },
      };
    }

    case "pathError": {
      const ref = rule.path ?? (w.spec.floor.lines[0] && linePoints(w.spec.floor.lines[0]));
      let sum = 0,
        n = 0,
        worst = 0,
        worstAt = 0;
      const odo = odometer();
      return {
        step(w) {
          if (!ref || w.steps % SAMPLE_MS || w.steps < (rule.fromMs ?? 0)) return;
          const c = chassis(w);
          odo.add(c.x, c.z);
          const d = distanceToPolyline(ref, c.x, c.z);
          sum += d;
          n++;
          if (d > worst) [worst, worstAt] = [d, w.steps];
        },
        result() {
          if (!ref) return fail("There is no reference path: give `path` or add a floor line.");
          if (odo.total < rule.minDistance)
            return fail(`The robot moved only ${cm(odo.total)} (needs ${cm(rule.minDistance)}).`);
          const mean = n ? sum / n : Infinity;
          if (mean > rule.maxMean)
            return fail(
              `The robot was ${cm(mean)} from the path on average (at most ${cm(rule.maxMean)}).`,
            );
          if (rule.maxError !== undefined && worst > rule.maxError)
            return fail(
              `The robot strayed ${cm(worst)} from the path at ${s(worstAt)} (at most ${cm(rule.maxError)}).`,
            );
          return ok(`Mean error ${cm(mean)}, worst ${cm(worst)}.`);
        },
      };
    }

    case "holdAltitude":
    case "depthHold": {
      const water = w.spec.water;
      const target = rule.type === "holdAltitude" ? rule.altitude : rule.depth;
      const what = rule.type === "holdAltitude" ? "altitude" : "depth";
      let worst = 0,
        worstAt = -1,
        n = 0;
      return {
        step(w) {
          if (w.steps < rule.fromMs || (rule.toMs !== undefined && w.steps > rule.toMs)) return;
          const y = chassis(w).y;
          const v = rule.type === "holdAltitude" ? y : (water?.level ?? 0) - y;
          n++;
          const d = Math.abs(v - target);
          if (d > worst) [worst, worstAt] = [d, w.steps];
        },
        result() {
          if (rule.type === "depthHold" && !water) return fail("The sandbox has no water.");
          if (!n) return fail(`The run ended before ${s(rule.fromMs)}.`);
          return worst <= rule.tolerance
            ? ok(`The ${what} stayed within ${cm(worst)} of ${target} m.`)
            : fail(
                `The ${what} was ${cm(worst)} off ${target} m at ${s(worstAt)} (at most ${cm(rule.tolerance)}). Tune the controller.`,
              );
        },
      };
    }

    case "maxTilt": {
      let worst = 0,
        worstAt = 0;
      const body = rule.body === undefined ? w.chassis : w.bodies.get(rule.body);
      const what = rule.body === undefined ? "The robot" : `"${rule.body}"`;
      return {
        step(w) {
          if (!body || w.steps < (rule.fromMs ?? 0)) return;
          // The angle of the body's up axis from vertical: pitch and roll together.
          const up = rotate(body.rotation(), { x: 0, y: 1, z: 0 });
          const t = (Math.acos(Math.max(-1, Math.min(1, up.y))) * 180) / Math.PI;
          if (t > worst) [worst, worstAt] = [t, w.steps];
        },
        result: () =>
          !body
            ? fail(`The robot has no body "${rule.body}".`)
            : worst <= rule.maxDeg
              ? ok(`${what} tilted at most ${deg(worst)}.`)
              : fail(
                  `${what} tilted ${deg(worst)} at ${s(worstAt)} (at most ${deg(rule.maxDeg)}).`,
                ),
      };
    }

    case "holdHeading": {
      let worst = 0,
        worstAt = -1,
        n = 0;
      return {
        step(w) {
          if (w.steps < rule.fromMs || (rule.toMs !== undefined && w.steps > rule.toMs)) return;
          const e = attitude(w.chassis.rotation()).heading - rule.heading;
          // The shortest way round: 179° and −179° are 2° apart.
          const d = Math.abs(((((e + 180) % 360) + 360) % 360) - 180);
          n++;
          if (d > worst) [worst, worstAt] = [d, w.steps];
        },
        result() {
          if (!n) return fail(`The run ended before ${s(rule.fromMs)}.`);
          return worst <= rule.tolerance
            ? ok(`The heading stayed within ${deg(worst)} of ${rule.heading}°.`)
            : fail(
                `The heading was ${deg(worst)} off ${rule.heading}° at ${s(worstAt)} (at most ${deg(rule.tolerance)}).`,
              );
        },
      };
    }

    case "hover": {
      const [hx, hz] = rule.position ?? w.spec.spawn.position;
      let drift = 0,
        alt = 0,
        n = 0;
      return {
        step(w) {
          if (w.steps < rule.fromMs) return;
          const c = chassis(w);
          n++;
          drift = Math.max(drift, Math.hypot(c.x - hx, c.z - hz));
          alt = Math.max(alt, Math.abs(c.y - rule.altitude));
        },
        result() {
          if (!n) return fail(`The run ended before ${s(rule.fromMs)}.`);
          if (alt > rule.tolerance)
            return fail(`The height was ${cm(alt)} off ${rule.altitude} m while hovering.`);
          if (drift > rule.radius)
            return fail(
              `The robot drifted ${cm(drift)} from its spot (at most ${cm(rule.radius)}).`,
            );
          return ok(`Hovered within ${cm(drift)} and ${cm(alt)} of the target.`);
        },
      };
    }

    case "passGates": {
      const gates = w.spec.gates.filter((g) => rule.gates.includes(g.id));
      const passed: string[] = [];
      let prev: { x: number; y: number; z: number } | undefined;
      return {
        step(w) {
          const c = chassis(w);
          if (prev)
            for (const g of gates)
              if (crosses(g, prev, c) && passed.at(-1) !== g.id) passed.push(g.id);
          prev = c;
        },
        result() {
          const missing = rule.gates.filter((id) => !gates.some((g) => g.id === id));
          if (missing.length) return fail(`The sandbox has no gate "${missing[0]}".`);
          if (!rule.ordered) {
            const not = rule.gates.filter((id) => !passed.includes(id));
            return not.length
              ? fail(`The robot did not pass gate${not.length > 1 ? "s" : ""} ${not.join(", ")}.`)
              : ok(`Passed every gate (${passed.join(", ")}).`);
          }
          let k = 0;
          for (const id of passed) if (id === rule.gates[k]) k++;
          if (k === rule.gates.length)
            return ok(`Passed the gates in order: ${rule.gates.join(", ")}.`);
          return fail(
            passed.length
              ? `The robot passed ${passed.join(", ")}, but the next gate in order is "${rule.gates[k]}".`
              : "The robot passed no gate.",
          );
        },
      };
    }

    case "servoAngle": {
      const j = w.robotSpec.joints.find((x) => x.id === rule.joint);
      const motor = j?.drive?.motor;
      const instance = motor
        ? w.robotSpec.bodies.flatMap((b) => b.parts).find((p) => p.id === motor)
        : undefined;
      const servo = instance && MECH_PARTS[instance.part]?.servo;
      const read = (w: World) => {
        const parent = w.bodies.get(j!.parent)!,
          child = w.bodies.get(j!.child)!;
        const n = Math.hypot(...j!.axis) || 1;
        const axis = { x: j!.axis[0] / n, y: j!.axis[1] / n, z: j!.axis[2] / n };
        let a = (jointAngle(parent, child, axis) * 180) / Math.PI;
        a = ((((a + 180) % 360) + 360) % 360) - 180;
        // A servo reads in its own degrees: the rest pose is its centre (range / 2).
        return servo ? a + servo.range / 2 : a;
      };
      let at: number | undefined;
      return {
        step(w) {
          if (j && rule.afterMs !== undefined && w.steps === Math.max(1, rule.afterMs))
            at = read(w);
        },
        result(w) {
          if (!j) return fail(`The robot has no joint "${rule.joint}".`);
          const angle = at ?? read(w);
          const when = rule.afterMs !== undefined ? `at ${s(rule.afterMs)}` : "at the end";
          return Math.abs(angle - rule.angle) <= rule.tolerance
            ? ok(`"${rule.joint}" was at ${deg(angle)} ${when}.`)
            : fail(
                `"${rule.joint}" was at ${deg(angle)} ${when}, not ${deg(rule.angle)} ± ${deg(rule.tolerance)}.`,
              );
        },
      };
    }

    case "objectInZone": {
      const goal = w.spec.goals.find((g) => g.id === rule.zone);
      const body = w.bodies.get(rule.object);
      let ever: number | undefined;
      const inside = () => {
        const t = body!.translation();
        return inGoal(goal!, t.x, t.z);
      };
      return {
        step(w) {
          if (goal && body && ever === undefined && w.steps % SAMPLE_MS === 0 && inside())
            ever = w.steps;
        },
        result() {
          if (!goal) return fail(`The sandbox has no goal zone "${rule.zone}".`);
          if (!body) return fail(`The sandbox has no object "${rule.object}".`);
          const t = body.translation();
          const where = `x ${t.x.toFixed(2)} m, z ${t.z.toFixed(2)} m`;
          if (rule.atEnd)
            return inside()
              ? ok(`"${rule.object}" is in "${rule.zone}".`)
              : fail(`"${rule.object}" ended at ${where}, outside "${rule.zone}".`);
          return ever !== undefined
            ? ok(`"${rule.object}" was in "${rule.zone}" at ${s(ever)}.`)
            : fail(`"${rule.object}" never got into "${rule.zone}" (it ended at ${where}).`);
        },
      };
    }

    case "drawingMatches": {
      let trace: [number, number][] = [];
      // Separate strokes, so a pen lifted between two lines does not count as drawing the gap.
      let strokes: [number, number][][] | undefined;
      const target = rule.closed ? [...rule.target, rule.target[0]!] : rule.target;
      const marks = rule.tool ? w.marks.find((m) => m.tool === rule.tool) : undefined;
      return {
        step(w) {
          if (rule.tool || w.steps % PEN_MS) return;
          const pen = rule.pen;
          if (pen) {
            const v = w.input(pen.input, NaN);
            if (
              !Number.isFinite(v) ||
              (pen.down === "below" ? v >= pen.threshold : v <= pen.threshold)
            )
              return;
          }
          trace.push(robotPoint(w, rule.point));
        },
        result() {
          if (rule.tool) {
            if (!marks) return fail(`The robot has no tool "${rule.tool}".`);
            // The mark points between the heights, each stroke its own polyline (a point lands
            // every half mark width while the tool moves, so strokes are densely sampled).
            trace = [];
            strokes = [];
            for (const st of marks.strokes) {
              const line: [number, number][] = [];
              for (let i = 0; i < st.length; i += 4) {
                const y = st[i + 1]!;
                if (rule.minHeight !== undefined && y < rule.minHeight) continue;
                if (rule.maxHeight !== undefined && y > rule.maxHeight) continue;
                line.push([st[i]!, st[i + 2]!]);
              }
              trace.push(...line);
              if (line.length) strokes.push(line);
            }
          }
          if (trace.length < 2)
            return fail(
              rule.tool ? `${rule.tool} never marked anything.` : "The pen never drew anything.",
            );
          const near = trace.filter(([x, z]) => distanceToPolyline(target, x, z) <= rule.tolerance);
          const precision = near.length / trace.length;
          // Points along the target every half tolerance; each must have ink near it.
          const samples: [number, number][] = [];
          for (let i = 1; i < target.length; i++) {
            const [a, b] = [target[i - 1]!, target[i]!];
            const n = Math.max(
              1,
              Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (rule.tolerance / 2)),
            );
            for (let k = 0; k < n; k++)
              samples.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
          }
          const covered = samples.filter(
            ([x, z]) =>
              (strokes
                ? Math.min(...strokes.map((l) => distanceToPolyline(l, x, z)))
                : distanceToPolyline(trace, x, z)) <= rule.tolerance,
          );
          const coverage = covered.length / samples.length;
          const pct = (v: number) => `${Math.round(v * 100)}%`;
          if (precision < rule.minPrecision)
            return fail(
              `Only ${pct(precision)} of the drawing is on the target shape (needs ${pct(rule.minPrecision)}).`,
            );
          if (coverage < rule.minCoverage)
            return fail(
              `The drawing covers only ${pct(coverage)} of the target shape (needs ${pct(rule.minCoverage)}).`,
            );
          return ok(
            `${pct(precision)} of the drawing is on the shape and it covers ${pct(coverage)}.`,
          );
        },
      };
    }

    case "stayAfloat": {
      const water = w.spec.water;
      let sank: number | undefined, capsized: number | undefined;
      return {
        step(w) {
          if (!water || w.steps < (rule.fromMs ?? 0)) return;
          if (sank === undefined && chassis(w).y < water.level - rule.margin) sank = w.steps;
          const a = attitude(w.chassis.rotation());
          if (capsized === undefined && Math.max(Math.abs(a.pitch), Math.abs(a.roll)) > CAPSIZE_DEG)
            capsized = w.steps;
        },
        result() {
          if (!water) return fail("The sandbox has no water.");
          if (sank !== undefined) return fail(`The robot sank below the surface at ${s(sank)}.`);
          if (capsized !== undefined) return fail(`The robot capsized at ${s(capsized)}.`);
          return ok("The robot stayed afloat and upright.");
        },
      };
    }

    case "coverage": {
      const goal = w.spec.goals.find((g) => g.id === rule.zone);
      // The zone's bounding box in cells; a cell counts when its centre is inside the zone.
      const r = goal ? (goal.halfSize ?? [goal.radius ?? 0, goal.radius ?? 0]) : [0, 0];
      const x0 = (goal?.center[0] ?? 0) - r[0]!,
        z0 = (goal?.center[1] ?? 0) - r[1]!;
      const nx = Math.ceil((2 * r[0]!) / rule.cell),
        nz = Math.ceil((2 * r[1]!) / rule.cell);
      const inZone = new Uint8Array(nx * nz);
      const swept = new Uint8Array(nx * nz);
      let cells = 0;
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          const cx = x0 + (i + 0.5) * rule.cell,
            cz = z0 + (j + 0.5) * rule.cell;
          if (goal && inGoal(goal, cx, cz)) {
            inZone[i * nz + j] = 1;
            cells++;
          }
        }
      let covered = 0;
      const reach = Math.ceil(rule.radius / rule.cell);
      return {
        step(w) {
          if (!goal || w.steps % SAMPLE_MS) return;
          const c = chassis(w);
          const ci = Math.floor((c.x - x0) / rule.cell),
            cj = Math.floor((c.z - z0) / rule.cell);
          for (let i = ci - reach; i <= ci + reach; i++)
            for (let j = cj - reach; j <= cj + reach; j++) {
              if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
              const k = i * nz + j;
              if (!inZone[k] || swept[k]) continue;
              const cx = x0 + (i + 0.5) * rule.cell,
                cz = z0 + (j + 0.5) * rule.cell;
              if (Math.hypot(cx - c.x, cz - c.z) <= rule.radius) {
                swept[k] = 1;
                covered++;
              }
            }
        },
        result() {
          if (!goal) return fail(`The sandbox has no goal zone "${rule.zone}".`);
          const share = cells ? covered / cells : 0;
          const pct = `${Math.round(share * 100)}%`;
          return share >= rule.minShare
            ? ok(`The robot swept ${pct} of "${rule.zone}".`)
            : fail(
                `The robot swept only ${pct} of "${rule.zone}" (needs ${Math.round(rule.minShare * 100)}%). Turn by different angles so it does not repeat the same path.`,
              );
        },
      };
    }

    case "stopAt": {
      let stillSince = 0;
      return {
        step(w) {
          const v = w.chassis.linvel();
          if (Math.hypot(v.x, v.z) > 0.01) stillSince = w.steps;
        },
        result(w) {
          const c = chassis(w);
          const err = Math.hypot(c.x - rule.position[0], c.z - rule.position[1]);
          const at = `(${c.x.toFixed(2)}, ${c.z.toFixed(2)})`;
          if (w.steps - stillSince < rule.stillMs)
            return fail(`The robot was still moving when the run ended, at ${at}.`);
          return err <= rule.maxError
            ? ok(`The robot stopped ${cm(err)} from the target.`)
            : fail(
                `The robot stopped at ${at}, ${cm(err)} from the target (at most ${cm(rule.maxError)}).`,
              );
        },
      };
    }

    case "followDistance": {
      const body = w.bodies.get(rule.object);
      let inside = 0,
        n = 0,
        near = Infinity,
        far = 0;
      return {
        step(w) {
          if (!body || w.steps % SAMPLE_MS || w.steps < (rule.fromMs ?? 0)) return;
          const c = chassis(w),
            t = body.translation();
          const d = Math.hypot(c.x - t.x, c.z - t.z);
          n++;
          near = Math.min(near, d);
          far = Math.max(far, d);
          if (d >= rule.min && d <= rule.max) inside++;
        },
        result() {
          if (!body) return fail(`The sandbox has no object "${rule.object}".`);
          if (!n) return fail("The run ended before the check started.");
          const share = inside / n;
          const pct = (v: number) => `${Math.round(v * 100)}%`;
          return share >= rule.minShare
            ? ok(`The robot kept its distance ${pct(share)} of the time.`)
            : fail(
                `The robot kept ${cm(rule.min)}–${cm(rule.max)} from "${rule.object}" only ${pct(share)} of the time (needs ${pct(rule.minShare)}); it came as close as ${cm(near)} and fell as far back as ${cm(far)}.`,
              );
        },
      };
    }

    case "visitZones": {
      const goals = rule.zones.map((id) => w.spec.goals.find((g) => g.id === id));
      const visited: string[] = [];
      return {
        step(w) {
          if (w.steps % SAMPLE_MS) return;
          const c = chassis(w);
          goals.forEach((g) => {
            if (g && inGoal(g, c.x, c.z) && visited.at(-1) !== g.id) visited.push(g.id);
          });
        },
        result() {
          const missing = rule.zones.find((_, i) => !goals[i]);
          if (missing) return fail(`The sandbox has no goal zone "${missing}".`);
          if (!rule.ordered) {
            const not = rule.zones.filter((id) => !visited.includes(id));
            return not.length
              ? fail(`The robot never reached ${not.join(", ")}.`)
              : ok(`The robot visited every zone.`);
          }
          let k = 0;
          for (const id of visited) if (id === rule.zones[k]) k++;
          if (k === rule.zones.length)
            return ok(`The robot visited ${rule.zones.join(", ")} in order.`);
          return fail(
            k
              ? `The robot reached ${rule.zones.slice(0, k).join(", ")}, but never "${rule.zones[k]}" after that.`
              : `The robot never reached "${rule.zones[0]}".`,
          );
        },
      };
    }

    case "platoon": {
      const all = [w, ...w.guests];
      let good = 0,
        n = 0,
        worst = { gap: 0, at: 0, robot: 1 };
      const odo = odometer();
      return {
        step(w) {
          if (w.steps % SAMPLE_MS || w.steps < (rule.fromMs ?? 0)) return;
          const lead = all[0]!.chassis.translation();
          odo.add(lead.x, lead.z);
          n++;
          let ok_ = true;
          for (let i = 1; i < all.length; i++) {
            const a = all[i - 1]!.chassis.translation(),
              b = all[i]!.chassis.translation();
            const gap = Math.hypot(a.x - b.x, a.z - b.z);
            if (gap < rule.min || gap > rule.max) {
              ok_ = false;
              const off = gap < rule.min ? rule.min - gap : gap - rule.max;
              const was = worst.gap < rule.min ? rule.min - worst.gap : worst.gap - rule.max;
              if (worst.gap === 0 || off > was) worst = { gap, at: w.steps, robot: i };
            }
          }
          if (ok_) good++;
        },
        result() {
          if (all.length < 2) return fail("A platoon needs at least two robots in the sandbox.");
          if (!n) return fail("The run ended before the check started.");
          if (odo.total < rule.minDistance)
            return fail(
              `The leader moved only ${cm(odo.total)} (needs ${cm(rule.minDistance)}). Is it driving?`,
            );
          const share = good / n;
          const pct = (v: number) => `${Math.round(v * 100)}%`;
          return share >= rule.minShare
            ? ok(
                `Every gap stayed in range ${pct(share)} of the time over ${odo.total.toFixed(2)} m.`,
              )
            : fail(
                `The gaps stayed ${cm(rule.min)}–${cm(rule.max)} only ${pct(share)} of the time (needs ${pct(rule.minShare)}); robot ${worst.robot} was ${cm(worst.gap)} behind the robot ahead at ${s(worst.at)}.`,
              );
        },
      };
    }

    case "formation": {
      const all = [w, ...w.guests];
      let good = 0,
        n = 0,
        worst = { err: 0, at: 0, robot: 1 };
      return {
        step(w) {
          if (w.steps % SAMPLE_MS || w.steps < (rule.fromMs ?? 0)) return;
          const lead = all[0]!.chassis.translation();
          n++;
          let ok_ = rule.altitude === undefined || lead.y >= rule.altitude;
          rule.offsets.forEach(([ox, oz], k) => {
            const g = all[k + 1];
            if (!g) return void (ok_ = false);
            const p = g.chassis.translation();
            const err = Math.hypot(p.x - lead.x - ox, p.z - lead.z - oz);
            if (err > rule.tolerance || (rule.altitude !== undefined && p.y < rule.altitude)) {
              ok_ = false;
              if (err > worst.err) worst = { err, at: w.steps, robot: k + 1 };
            }
          });
          if (ok_) good++;
        },
        result() {
          if (all.length < rule.offsets.length + 1)
            return fail(
              `The formation has ${rule.offsets.length + 1} places but the sandbox has ${all.length} robots.`,
            );
          if (!n) return fail("The run ended before the check started.");
          const share = good / n;
          const pct = (v: number) => `${Math.round(v * 100)}%`;
          const height = rule.altitude !== undefined ? `, at least ${rule.altitude} m up` : "";
          return share >= rule.minShare
            ? ok(`The robots held the formation${height} ${pct(share)} of the time.`)
            : fail(
                `The robots held the formation${height} only ${pct(share)} of the time (needs ${pct(rule.minShare)}); robot ${worst.robot} was ${cm(worst.err)} from its place at ${s(worst.at)}.`,
              );
        },
      };
    }

    case "robotsApart": {
      const all = [w, ...w.guests];
      let closest = Infinity,
        at = 0,
        pair = [0, 1];
      return {
        step(w) {
          if (w.steps % SAMPLE_MS || w.steps < (rule.fromMs ?? 0)) return;
          for (let i = 0; i < all.length; i++)
            for (let j = i + 1; j < all.length; j++) {
              const a = all[i]!.chassis.translation(),
                b = all[j]!.chassis.translation();
              const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
              if (d < closest) [closest, at, pair] = [d, w.steps, [i, j]];
            }
        },
        result() {
          if (all.length < 2) return fail("The sandbox has only one robot.");
          return closest >= rule.min
            ? ok(`The robots never came closer than ${cm(closest)}.`)
            : fail(
                `Robots ${pair[0]} and ${pair[1]} came within ${cm(closest)} of each other at ${s(at)} (at least ${cm(rule.min)}).`,
              );
        },
      };
    }

    case "wheelsOnGround": {
      const wheels = w.wheels.map((x) => x.body);
      let good = 0,
        n = 0,
        fewest = Infinity,
        fewestAt = 0;
      return {
        step(w) {
          if (w.steps % SAMPLE_MS || w.steps < (rule.fromMs ?? 0)) return;
          let down = 0;
          for (const b of wheels) {
            let touch = false;
            for (let i = 0; i < b.numColliders() && !touch; i++)
              w.physics.contactPair(b.collider(i), w.floorCollider, (m) => {
                for (let k = 0; k < m.numContacts(); k++)
                  if (m.contactDist(k) <= 0.002) touch = true;
              });
            if (touch) down++;
          }
          n++;
          if (down >= rule.minWheels) good++;
          if (down < fewest) [fewest, fewestAt] = [down, w.steps];
        },
        result() {
          if (!n) return fail("The run ended before the check started.");
          const share = good / n;
          const pct = (v: number) => `${Math.round(v * 100)}%`;
          return share >= rule.minShare
            ? ok(`${rule.minWheels} or more wheels were down ${pct(share)} of the time.`)
            : fail(
                `Only ${pct(share)} of the time had ${rule.minWheels} wheels down (needs ${pct(rule.minShare)}); at ${s(fewestAt)} just ${fewest} touched the ground.`,
              );
        },
      };
    }

    case "pushOut": {
      const goal = w.spec.goals.find((g) => g.id === rule.zone);
      const body = w.bodies.get(rule.object);
      let outAt: number | undefined;
      let robotOutAt: number | undefined;
      return {
        step(w) {
          if (!goal || !body || outAt !== undefined || w.steps % SAMPLE_MS) return;
          const c = chassis(w);
          if (robotOutAt === undefined && !inGoal(goal, c.x, c.z)) robotOutAt = w.steps;
          const t = body.translation();
          if (!inGoal(goal, t.x, t.z)) outAt = w.steps;
        },
        result() {
          if (!goal) return fail(`The sandbox has no goal zone "${rule.zone}".`);
          if (!body) return fail(`The sandbox has no object "${rule.object}".`);
          if (robotOutAt !== undefined && (outAt === undefined || robotOutAt <= outAt))
            return fail(`The robot left "${rule.zone}" itself at ${s(robotOutAt)}.`);
          if (outAt === undefined) return fail(`"${rule.object}" stayed inside "${rule.zone}".`);
          if (rule.maxMs !== undefined && outAt > rule.maxMs)
            return fail(
              `"${rule.object}" went out at ${s(outAt)}, later than ${s(rule.maxMs)}. Find it sooner and push harder.`,
            );
          return ok(`"${rule.object}" was pushed out of "${rule.zone}" at ${s(outAt)}.`, outAt);
        },
      };
    }

    case "stayInZone": {
      const goal = w.spec.goals.find((g) => g.id === rule.zone);
      let left: { t: number; x: number; z: number } | undefined;
      return {
        step(w) {
          if (!goal || left || w.steps % SAMPLE_MS || w.steps < (rule.fromMs ?? 0)) return;
          const c = chassis(w);
          if (!inGoal(goal, c.x, c.z)) left = { t: w.steps, x: c.x, z: c.z };
        },
        result: () =>
          !goal
            ? fail(`The sandbox has no goal zone "${rule.zone}".`)
            : left
              ? fail(
                  `The robot left "${rule.zone}" at ${s(left.t)} (at x ${left.x.toFixed(2)} m, z ${left.z.toFixed(2)} m). Check the edge sensors.`,
                )
              : ok(`The robot stayed inside "${rule.zone}".`),
      };
    }

    case "lapTime": {
      // Gates are checked every step (a fast robot crosses a 2 cm line in a few ms); zones
      // every SAMPLE_MS like the other zone rules.
      const start = rule.start ? w.spec.gates.find((g) => g.id === rule.start) : undefined;
      const gates = rule.gates.map((id) => w.spec.gates.find((g) => g.id === id));
      const zones = rule.zones.map((id) => w.spec.goals.find((g) => g.id === id));
      const finish = w.spec.goals.find((g) => g.id === rule.finish);
      let startedAt: number | undefined = rule.start ? undefined : 0;
      let gate = 0,
        zone = 0;
      let finishedAt: number | undefined;
      let offLine: { t: number; d: number } | undefined;
      let prev: { x: number; y: number; z: number } | undefined;
      return {
        step(w) {
          if (finishedAt !== undefined) return;
          const c = chassis(w);
          if (prev) {
            if (startedAt === undefined && start && crosses(start, prev, c)) startedAt = w.steps;
            else if (startedAt !== undefined && gates[gate] && crosses(gates[gate]!, prev, c))
              gate++;
          }
          prev = c;
          if (startedAt === undefined || w.steps % SAMPLE_MS) return;
          if (rule.maxOffLine !== undefined && !offLine) {
            const d = distanceToLine(w.spec, c.x, c.z);
            if (d > rule.maxOffLine) offLine = { t: w.steps, d };
          }
          if (zones[zone] && inGoal(zones[zone]!, c.x, c.z)) zone++;
          if (gate === gates.length && zone === zones.length && finish && inGoal(finish, c.x, c.z))
            finishedAt = w.steps;
        },
        result() {
          const missing =
            (rule.start && !start && rule.start) ||
            rule.gates.find((_, i) => !gates[i]) ||
            rule.zones.find((_, i) => !zones[i]) ||
            (!finish && rule.finish);
          if (missing) return fail(`The sandbox has no gate or zone "${missing}".`);
          if (startedAt === undefined)
            return fail(`The robot never crossed the start "${rule.start}".`);
          if (finishedAt === undefined) {
            const next =
              gate < gates.length
                ? `gate "${rule.gates[gate]}"`
                : zone < zones.length
                  ? `zone "${rule.zones[zone]}"`
                  : `the finish "${rule.finish}"`;
            return fail(`The robot did not finish: it never reached ${next}.`);
          }
          if (offLine)
            return fail(
              `The robot left the line by ${cm(offLine.d)} at ${s(offLine.t)} (at most ${cm(rule.maxOffLine!)} allowed): the lap must follow the line.`,
            );
          const time = finishedAt - startedAt;
          if (rule.maxMs !== undefined && time > rule.maxMs)
            return fail(`The run took ${s(time)}, longer than ${s(rule.maxMs)}.`);
          return ok(`Finished in ${s(time)}.`, time);
        },
      };
    }

    case "batteryLeft":
      return {
        step() {},
        result(w) {
          if (!w.battery) return fail("The robot has no battery.");
          const pct = w.battery.soc * 100;
          return pct >= rule.minPercent
            ? ok(`${pct.toFixed(0)}% of the battery is left.`)
            : fail(`Only ${pct.toFixed(0)}% of the battery is left (needs ${rule.minPercent}%).`);
        },
      };
  }
}

/** The sandbox a graded run uses: the checkpoints' world, else the project's own. */
function sandboxOf(project: Project, cp: Checkpoints): WorldSpecInput {
  const own = (project as Project & { world?: unknown }).world;
  const w = cp.world ?? own;
  if (typeof w === "string") {
    const make = SANDBOXES[w];
    if (!make) throw new Error(`Unknown sandbox "${w}"`);
    return make();
  }
  if (!w) throw new Error("This project has no sandbox to grade the robot in");
  return w as WorldSpecInput;
}

/**
 * The grader's physics: the robot in its sandbox with the actuator and sensor bridges, run
 * in lockstep with the board. Pass it as `GradeOptions.sandbox` after `await prepareWorld()`.
 */
export const worldSandbox = (
  runner: AvrRunner,
  project: Project,
  cp: Checkpoints,
  net?: () => NetworkModule,
  publish?: (topic: string, payload: Uint8Array) => void,
): Sandbox & { world: World } => {
  const raw = (project as Project & { robot?: unknown }).robot;
  if (!raw) throw new Error("This project has no robot to grade");
  const robot = parseRobotSpec(raw);
  // Device models the robot worker attaches: drivers the actuator bridge reads, sensors the
  // sensor bridge feeds.
  const models = runner as unknown as ModelRunner;
  const drives = new Set<string>();
  const bindings = modelBindings(project);
  for (const spec of bindings) {
    const instance = attachModel(models, spec.model, spec);
    for (const pin of instance?.drives ?? []) drives.add(pin);
  }
  const bridges = (m: ModelRunner) => [
    // The bridges only read the engine's device models.
    ...actuatorBridge()({ models: m } as Engine),
    sensorPlugin((part) => partDevice(m, part)),
    // Camera frames go over the run's broker (T15.29).
    cameraPlugin(publish),
  ];
  const world = new World(robot, sandboxOf(project, cp), {
    seed: cp.seed ?? 1,
    plugins: bridges(models),
  });
  // Several robots (T15.27): one more Uno per fleet place, the same firmware and circuit, its
  // robot number in EEPROM byte 0 (0 for the first), and the same in-memory broker.
  runner.eeprom.writeMemory(0, 0);
  const guests: AvrRunner[] = [];
  try {
    for (let i = 0; i < world.spec.fleet.length; i++) {
      const g = new AvrRunner(runner.program, runner.board);
      g.eeprom.writeMemory(0, i + 1);
      if (net) g.addI2CDevice(NETWORK_MODULE_ADDRESS, net());
      const gm = g as unknown as ModelRunner;
      for (const spec of bindings) attachModel(gm, spec.model, spec);
      world.addGuest(bridges(gm));
      guests.push(g);
    }
  } catch (e) {
    world.free();
    throw e;
  }
  const probes = new Map(
    cp.rules.filter(isWorldRule).map((r) => [r as WorldRule, probeFor(r, world)] as const),
  );
  let owed = 0;
  return {
    drives,
    // For tests and traces: the world being graded.
    world,
    runFor(ms) {
      owed += ms;
      while (owed >= 1 - 1e-9) {
        runner.runFor(1);
        for (const g of guests) g.runFor(1);
        world.step();
        for (const p of probes.values()) p.step(world);
        owed -= 1;
      }
    },
    evaluate(rule) {
      const p = probes.get(rule);
      if (!p) throw new Error(`No probe for rule ${rule.type}`);
      return p.result(world);
    },
    free: () => world.free(),
  };
};

export interface WorldCheck {
  robot: unknown;
  world: WorldSpecInput;
  /** World rules, as in a checkpoints file. */
  rules: unknown[];
  ms: number;
  /** Actuator inputs to apply at their steps, as a sketch's bridge would set them. */
  inputs?: InputEvent[];
  /** Extra world plugins: a controller written in TypeScript, a test force. */
  plugins?: WorldPlugin[];
  /** Plugins for each fleet place's robot, in order; every place gets a robot, as in `grade`. */
  guestPlugins?: WorldPlugin[][];
  seed?: number;
}

/**
 * World rules on a run without firmware: scripted actuator inputs and plugins drive the robot.
 * For rule tests and for checking a sandbox; lessons grade through `grade` with `worldSandbox`.
 */
export async function checkWorld(
  c: WorldCheck,
): Promise<{ passed: boolean; results: RuleResult[] }> {
  await initPhysics();
  const rules = c.rules.map((r) => Checkpoint.parse(r));
  for (const r of rules) if (!isWorldRule(r)) throw new Error(`"${r.type}" is not a world rule`);
  const world = new World(parseRobotSpec(c.robot), c.world, {
    seed: c.seed ?? 1,
    plugins: c.plugins,
  });
  try {
    for (let i = 0; i < world.spec.fleet.length; i++) world.addGuest(c.guestPlugins?.[i]);
    const probes = rules.map((r) => probeFor(r as WorldRule, world));
    const events = [...(c.inputs ?? [])].sort((a, b) => a.step - b.step);
    let next = 0;
    for (let i = 0; i < c.ms; i++) {
      while (next < events.length && events[next]!.step <= world.steps) {
        const e = events[next++]!;
        world.setInput(e.id, e.value);
      }
      world.step();
      for (const p of probes) p.step(world);
    }
    const results = rules.map((rule, i) => ({
      rule,
      description: describeCheckpoint(rule),
      ...probes[i]!.result(world),
    }));
    return { passed: results.every((r) => r.passed), results };
  } finally {
    world.free();
  }
}
