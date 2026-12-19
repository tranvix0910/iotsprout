import type { RevoluteImpulseJoint, RigidBody } from "@dimforge/rapier3d-compat";
import {
  placeParts,
  primitiveRotation,
  volume,
  type FinParams,
  type FoilParams,
  type PlacedPart,
  type ServoParams,
  type ThrusterParams,
} from "@iotsprout/robot";
import { actuatorInput } from "./actuators/bridge";
import {
  AIR_DENSITY,
  WATER_DENSITY,
  buoyancy,
  dragForce,
  localHalfSize,
  rotationDrag,
  samplePoints,
  submergedFraction,
} from "./forces/buoyancy";
import { finThrust } from "./forces/fin";
import { foilForce } from "./forces/foil";
import { servoSpeed, servoTarget, slew } from "./forces/servo";
import { thrusterThrust } from "./forces/thruster";
import { rotate, type Quat, type V3 } from "./math";
import { STEP_S, type World, type WorldPlugin } from "./world";

/*
 * Boats and underwater robots in the world (T15.23, T15.24). With `water` in the WorldSpec,
 * every step this plugin adds to each robot body, as impulses (force × 1 ms):
 *
 * - buoyancy at the body's sample cells (forces/buoyancy.ts), so trim and heel come out of the
 *   hull's shape;
 * - water drag on every part, linear + quadratic per part axis, and rotational damping;
 * - thruster thrust (forces/thruster.ts) from its motor driver channel or ESC;
 * - foil forces of keels, rudders and sails (forces/foil.ts) from the water or the apparent
 *   wind;
 * - fin thrust of flapping tails (forces/fin.ts).
 *
 * Forces are summed per body in plain JS and applied once per body per step. Thrusters and
 * sails also go into `world.forces` for the thrust overlay.
 *
 * Known limits: those of each force model; thrusters draw nothing from the battery; the wind
 * on sails is the WorldSpec's steady wind (gusts are ignored); parts above water feel no air
 * drag except sails; no waves.
 */

type Vec3 = [number, number, number];
const v3 = (a: readonly number[]): V3 => ({ x: a[0]!, y: a[1]!, z: a[2]! });
const q4 = (q: readonly number[]): Quat => ({ x: q[0]!, y: q[1]!, z: q[2]!, w: q[3]! });
const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V3, b: V3): V3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const conj = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
function qmul(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

/** A buoyancy cell in its body's frame: centre, volume, vertical half extent when level. */
interface Cell {
  at: V3;
  volume: number;
  half: number;
}

/** One part as the water sees it: drag box, cells, and what it does. */
interface WetPart {
  id: string;
  body: RigidBody;
  /** Part origin and rotation in the body frame. */
  at: V3;
  rot: Quat;
  /** Centre and half sizes of the part's geometry bounds in the part frame. */
  centre: V3;
  half: Vec3;
  cd: Vec3;
  /** Buoyancy cells (body frame), and probe points for the submerged share. */
  cells: Cell[];
  probes: Cell[];
  thruster?: { params: ThrusterParams; input: string; axis: V3 };
  foil?: FoilParams;
  fin?: FinParams;
}

/** World pose of a point given in a body's frame. */
function toWorld(body: RigidBody, p: V3): V3 {
  return add(body.translation(), rotate(body.rotation(), p));
}

/** The world input that commands a part linked to the circuit (driver channel, ESC or part). */
export function linkInput(part: PlacedPart): string {
  const l = part.instance.link;
  if (l?.driver !== undefined && l.channel !== undefined)
    return actuatorInput(l.driver, String(l.channel));
  return l?.motor ?? l?.driver ?? part.instance.id;
}

function wetParts(w: World): WetPart[] {
  const spec = w.robotSpec;
  const placed = placeParts(spec);
  const origin = new Map(spec.bodies.map((b) => [b.id, v3(b.at)]));
  const out: WetPart[] = [];
  // Custom shapes of a body count as a part each, at the body origin, with no extra behaviour.
  const items: {
    id: string;
    body: string;
    at: number[];
    rot: number[];
    def: Pick<PlacedPart["def"], "geometry" | "hullDrag" | "thruster" | "foil" | "fin">;
    part?: PlacedPart;
  }[] = [
    ...placed.map((p) => ({
      id: p.instance.id,
      body: p.body,
      at: p.at,
      rot: p.rot,
      def: p.def,
      part: p,
    })),
    ...spec.bodies.flatMap((b) =>
      b.custom.map((c, i) => ({
        id: `${b.id}:custom${i}`,
        body: b.id,
        at: b.at,
        rot: [0, 0, 0, 1],
        def: { geometry: [c] },
      })),
    ),
  ];
  for (const p of items) {
    const body = w.bodies.get(p.body);
    if (!body) continue;
    const at = sub(v3(p.at), origin.get(p.body)!);
    const rot = q4(p.rot);
    const lo: Vec3 = [Infinity, Infinity, Infinity],
      hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    const cells: Cell[] = [],
      probes: Cell[] = [];
    for (const g of p.def.geometry) {
      if (g.shape === "torus") continue;
      const gq = q4(primitiveRotation(g));
      const h = localHalfSize(g);
      // Bounds of this primitive in the part frame.
      for (const sx of [-1, 1])
        for (const sy of [-1, 1])
          for (const sz of [-1, 1]) {
            const c = add(v3(g.at), rotate(gq, { x: sx * h[0], y: sy * h[1], z: sz * h[2] }));
            [c.x, c.y, c.z].forEach((v, i) => {
              lo[i] = Math.min(lo[i]!, v);
              hi[i] = Math.max(hi[i]!, v);
            });
          }
      const { points, cell } = samplePoints(g);
      const cv = (volume(g) * g.displace) / points.length;
      // Vertical half extent of a cell when the part is level: its cell box turned upright.
      const up = rotate(conj(qmul(rot, gq)), { x: 0, y: 1, z: 0 });
      const half =
        0.5 * (Math.abs(up.x) * cell[0] + Math.abs(up.y) * cell[1] + Math.abs(up.z) * cell[2]);
      for (const pt of points) {
        const inPart = add(v3(g.at), rotate(gq, v3(pt)));
        const c = { at: add(at, rotate(rot, inPart)), volume: cv, half };
        probes.push(c);
        if (cv > 0) cells.push(c);
      }
    }
    if (!probes.length) continue;
    const def = p.def;
    out.push({
      id: p.id,
      body,
      at,
      rot,
      centre: { x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2 },
      half: [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2],
      cd: def.hullDrag ?? [1, 1, 1],
      cells,
      probes,
      thruster: def.thruster && {
        params: def.thruster,
        input: p.part ? linkInput(p.part) : p.id,
        axis: v3(def.thruster.axis ?? [1, 0, 0]),
      },
      foil: def.foil,
      fin: def.fin,
    });
  }
  return out;
}

/** Force and torque about the body's centre of mass, summed over a step. */
interface Wrench {
  force: V3;
  torque: V3;
  com: V3;
}

/** Buoyancy, drag, thrusters, foils and fins on a robot in the sandbox's water. */
export function marinePlugin(): WorldPlugin {
  let parts: WetPart[] = [];
  let wrenches = new Map<RigidBody, Wrench>();
  return {
    name: "marine",
    setup(w) {
      parts = wetParts(w);
    },
    beforeStep(w) {
      const water = w.spec.water;
      if (!water) return;
      const g = w.spec.gravity;
      const current: V3 = { x: water.current[0], y: 0, z: water.current[1] };
      const windV = w.spec.wind?.velocity ?? [0, 0, 0];
      const wind = v3(windV);
      const area = water.area;
      const wet = (p: V3) =>
        !area ||
        (p.x >= Math.min(area[0][0], area[1][0]) &&
          p.x <= Math.max(area[0][0], area[1][0]) &&
          p.z >= Math.min(area[0][1], area[1][1]) &&
          p.z <= Math.max(area[0][1], area[1][1]));
      const depthAt = (p: V3) => (wet(p) ? water.level - p.y : -Infinity);
      wrenches = new Map();
      const wrench = (b: RigidBody) => {
        let x = wrenches.get(b);
        if (!x) {
          x = { force: { x: 0, y: 0, z: 0 }, torque: { x: 0, y: 0, z: 0 }, com: b.worldCom() };
          wrenches.set(b, x);
        }
        return x;
      };
      const push = (b: RigidBody, at: V3, f: V3) => {
        const x = wrench(b);
        x.force = add(x.force, f);
        x.torque = add(x.torque, cross(sub(at, x.com), f));
      };

      for (const p of parts) {
        const q = p.body.rotation();
        // Buoyancy, cell by cell; the probes give the part's submerged share.
        let wetShare = 0;
        for (const c of p.probes) {
          const at = toWorld(p.body, c.at);
          const f = submergedFraction(depthAt(at), c.half);
          wetShare += f;
          if (f > 0 && c.volume > 0)
            push(p.body, at, { x: 0, y: buoyancy(c.volume, f, WATER_DENSITY, g), z: 0 });
        }
        wetShare /= p.probes.length;
        const pq = qmul(q, p.rot);
        const centre = toWorld(p.body, add(p.at, rotate(p.rot, p.centre)));
        const vel = v3Of(p.body.velocityAtPoint(centre));
        const rel = sub(current, vel); // water velocity relative to the part

        // Drag on the part's box (foils have their own drag).
        if (wetShare > 0 && !p.foil) {
          const local = rotate(conj(pq), scale(rel, -1)); // part velocity through the water
          const [hx, hy, hz] = p.half;
          const faces: Vec3 = [4 * hy * hz, 4 * hx * hz, 4 * hx * hy];
          const f = {
            x: dragForce(local.x, faces[0], p.cd[0]),
            y: dragForce(local.y, faces[1], p.cd[1]),
            z: dragForce(local.z, faces[2], p.cd[2]),
          };
          // Never more than takes the part's own share of momentum out in one step.
          const cap = (0.5 * p.body.mass()) / STEP_S;
          const fx = clampAxis(f.x, local.x, cap),
            fy = clampAxis(f.y, local.y, cap),
            fz = clampAxis(f.z, local.z, cap);
          push(p.body, centre, rotate(pq, scale({ x: fx, y: fy, z: fz }, wetShare)));
          const wl = rotate(conj(pq), v3Of(p.body.angvel()));
          const cd = (p.cd[0] + p.cd[1] + p.cd[2]) / 3;
          const tl = {
            x: rotationDrag(wl.x, hy, hz, hx, cd),
            y: rotationDrag(wl.y, hx, hz, hy, cd),
            z: rotationDrag(wl.z, hx, hy, hz, cd),
          };
          const r = Math.max(hx, hy, hz);
          const tcap = (0.25 * p.body.mass() * r * r) / STEP_S;
          const t = {
            x: clampAxis(tl.x, wl.x, tcap),
            y: clampAxis(tl.y, wl.y, tcap),
            z: clampAxis(tl.z, wl.z, tcap),
          };
          const x = wrench(p.body);
          x.torque = add(x.torque, rotate(pq, scale(t, wetShare)));
        }

        // Thrusters push only under water (a prop in the air just spins).
        if (p.thruster && depthAt(centre) > 0) {
          const axis = rotate(pq, p.thruster.axis);
          const u = dot(scale(rel, -1), axis);
          const t = thrusterThrust(p.thruster.params, w.input(p.thruster.input), u);
          const f = scale(axis, t);
          push(p.body, centre, f);
          if (t) w.forces.set(p.id, { at: centre, force: f });
        }

        // Keels and rudders in the water, sails in the wind.
        if (p.foil) {
          const fp = p.foil;
          const at = toWorld(p.body, add(p.at, rotate(p.rot, v3(fp.at))));
          const inWater = depthAt(at) > 0;
          if (fp.fluid === "water" ? inWater : !inWater) {
            const pv = v3Of(p.body.velocityAtPoint(at));
            const flow = sub(fp.fluid === "water" ? current : wind, pv);
            const chord = rotate(pq, v3(fp.chord));
            const normal = rotate(pq, v3(fp.normal));
            const rho = fp.fluid === "water" ? WATER_DENSITY : AIR_DENSITY;
            const { fc, fn } = foilForce(fp, dot(flow, chord), dot(flow, normal), rho);
            const f = add(scale(chord, fc), scale(normal, fn));
            push(p.body, at, f);
            if (fp.fluid === "air") w.forces.set(p.id, { at, force: f });
          }
        }

        // A flapping fin pushes its robot forward along the root body's axis.
        if (p.fin && depthAt(centre) > 0) {
          const root = w.chassis;
          const fwd = rotate(root.rotation(), { x: 1, y: 0, z: 0 });
          const side = rotate(root.rotation(), { x: 0, y: 0, z: 1 });
          const tip = toWorld(p.body, add(p.at, rotate(p.rot, { x: -p.fin.length, y: 0, z: 0 })));
          const tv = sub(v3Of(p.body.velocityAtPoint(tip)), current);
          const t = finThrust(p.fin, dot(tv, side), dot(tv, fwd), WATER_DENSITY);
          push(p.body, tip, scale(fwd, t));
        }
      }

      for (const [b, x] of wrenches) {
        b.applyImpulse(scale(x.force, STEP_S), true);
        b.applyTorqueImpulse(scale(x.torque, STEP_S), true);
      }
    },
  };
}

const v3Of = (v: { x: number; y: number; z: number }): V3 => ({ x: v.x, y: v.y, z: v.z });

/** A drag force along one axis, limited so it can at most stop the motion it opposes. */
function clampAxis(f: number, v: number, capPerSpeed: number): number {
  const most = capPerSpeed * Math.abs(v);
  return Math.max(-most, Math.min(most, f));
}

/**
 * A sail sheet (T15.23): the winch servo's pulse sets how much rope is out, as a share of its
 * travel, and so how far the boom may swing either side of the centreline (`maxDeg` with the
 * sheet all the way out). The boom's joint limits follow the winch at its rated speed; the
 * wind pushes the boom out against them. The joint also gets a little friction so the boom
 * does not bounce on the sheet.
 *
 * Known limits: the rope is a hard stop (no stretch); the boom swings freely inside it (no
 * vang or twist); the winch speed is the servo's rated speed, without load.
 */
export function sheetPlugin(
  jointId: string,
  input: string,
  winch: ServoParams,
  maxDeg: number,
): WorldPlugin & { state: { limitDeg: number } } {
  let joint: RevoluteImpulseJoint | undefined;
  const state = { limitDeg: maxDeg };
  return {
    name: `sheet:${jointId}`,
    state,
    setup(w) {
      joint = w.joints.get(jointId) as RevoluteImpulseJoint | undefined;
      joint?.configureMotorVelocity(0, 0.002);
      // Dead downwind a boom on the centreline is balanced but unstable; a real one never sits
      // exactly there. A tiny push to port breaks the symmetry once.
      joint
        ?.body2()
        .applyTorqueImpulse(rotate(joint.body1().rotation(), { x: 0, y: 1e-5, z: 0 }), true);
    },
    beforeStep(w) {
      if (!joint) return;
      const pulse = w.input(input, NaN);
      const out = Number.isNaN(pulse) ? 1 : servoTarget(winch, pulse) / winch.range;
      // The winch turns at its rated speed: a share of the travel per second.
      const rate = (servoSpeed(winch) / winch.range) * maxDeg;
      state.limitDeg = slew(state.limitDeg, out * maxDeg, rate, STEP_S);
      const r = (Math.max(0.5, state.limitDeg) * Math.PI) / 180;
      joint.setLimits(-r, r);
    },
  };
}
