import type { RigidBody } from "@dimforge/rapier3d-compat";
import type { PlacedPart, RobotSpec, ServoParams, WingParams } from "@iotsprout/robot";
import { ROTOR_LOAD_FACTOR, RHO } from "./forces/rotor";
import {
  flapStep,
  headSpeedStep,
  rotorHeadConstants,
  rotorHeadForce,
  type RotorHeadConstants,
} from "./forces/rotorHead";
import { servoSpeed, servoTarget, slew } from "./forces/servo";
import { flapEffectiveness, flapMoment, stripForce } from "./forces/wing";
import { linkInput } from "./marine";
import { rotate, type Quat, type V3 } from "./math";
import type { World, WorldPlugin } from "./world";

/*
 * Aircraft in the world (T15.22). Every step, as impulses (force × 1 ms):
 *
 * - wings, tailplanes and fins (forces/wing.ts), cut into spanwise strips; each strip sees the
 *   air velocity at its own centre (body velocity + ω × r − wind), so rolling, pitching and
 *   yawing are damped by the surfaces themselves and a stalled wing drops;
 * - control surfaces: each surface's servo is slewed as a real servo is (forces/servo.ts), and
 *   its deflection adds τ·δ to the angle of attack of the wing strips its span covers;
 * - parasite drag of fuselages and pods (`dragArea`, C_D·A) at each part's origin;
 * - helicopter rotors (forces/rotorHead.ts): head speed from the motor through the gear, blade
 *   pitch from the swashplate servos, thrust along the tilted disc, the hub moment, and the
 *   shaft torque twisting the frame (the tail rotor must cancel it);
 * - free wheels with rolling resistance are braked by C_rr × their share of the weight.
 *
 * Lift and thrust go into `world.forces` (one arrow per wing) for the overlay.
 *
 * Known limits: those of the wing and rotor-head models; the surfaces do not move their meshes;
 * no propeller slipstream over the tail; the ESC's motor (forces/rotor.ts) feels no load from a
 * rotor head (the head speed is the governor's, though the pack's sag under the head's current from the last step lowers it); a robot with wings feels no bluff-body drag of
 * its bounding box, only these drag areas and the wings' C_D0.
 */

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
const norm = (a: V3): V3 => scale(a, 1 / (Math.hypot(a.x, a.y, a.z) || 1));
const RAD = Math.PI / 180;

/** A servo as the aero model sees it: its input and slewed angle off centre, degrees. */
interface AeroServo {
  input: string;
  params: ServoParams;
  angle: number;
}

interface Strip {
  /** Centre in the body frame. */
  at: V3;
  /** Normal (lift side) in the body frame: the wing's, tilted by the dihedral. */
  normal: V3;
  area: number;
  /** Surfaces behind this strip: their τ and servo. */
  flaps: {
    tau: number;
    /** ∂C_m/∂δ about the quarter chord, per radian. */
    cm: number;
    servo: AeroServo;
    sign: number;
    ratio: number;
    max: number;
  }[];
}

export interface WingState {
  id: string;
  body: RigidBody;
  params: WingParams;
  /** Chord, normal and span directions in the body frame. */
  chord: V3;
  normal: V3;
  strips: Strip[];
  /** Mean chord area / span, m. */
  meanChord: number;
  /** Last step: mean angle of attack, degrees; strips stalled; total lift, N. */
  alphaDeg: number;
  stalled: number;
  lift: number;
}

export interface RotorHeadState {
  id: string;
  body: RigidBody;
  constants: RotorHeadConstants;
  /** Hub centre and spin axis (thrust direction at zero tilt) in the body frame. */
  at: V3;
  axis: V3;
  /** Two in-plane axes for the disc tilt: roll (about the body's x) and pitch (about z). */
  rollAxis: V3;
  pitchAxis: V3;
  /** Rotor speed and the drive: an ESC input and gear, or another head. */
  speed: number;
  drive: { input?: string; kv?: number; from?: RotorHeadState; gear: number };
  servos: { servo: AeroServo; collective: number; roll: number; pitch: number }[];
  twist: number;
  /** Disc tilt about rollAxis and pitchAxis, rad; collective, rad; thrust, N. */
  tilt: [number, number];
  collective: number;
  thrust: number;
}

export interface DragPart {
  body: RigidBody;
  at: V3;
  area: number;
}

/** Builds the aero model of a robot; undefined when it has no wings, drag parts or rotors. */
export function buildAero(
  spec: RobotSpec,
  placed: PlacedPart[],
  bodies: Map<string, RigidBody>,
): { wings: WingState[]; heads: RotorHeadState[]; drag: DragPart[] } | undefined {
  const origin = new Map(spec.bodies.map((b) => [b.id, v3(b.at)]));
  const byId = new Map(placed.map((p) => [p.instance.id, p]));
  const servos = new Map<string, AeroServo>();
  const servo = (id: string): AeroServo => {
    let s = servos.get(id);
    if (!s) {
      const p = byId.get(id)!;
      s = { input: linkInput(p), params: p.def.servo!, angle: 0 };
      servos.set(id, s);
    }
    return s;
  };
  // A point and a direction of a part, in its body's frame.
  const local = (p: PlacedPart, at: readonly number[]) =>
    add(sub(v3(p.at), origin.get(p.body)!), rotate(q4(p.rot), v3(at)));
  const dir = (p: PlacedPart, d: readonly number[]) => norm(rotate(q4(p.rot), v3(d)));

  const wings: WingState[] = [];
  for (const p of placed) {
    const w = p.def.wing;
    const body = bodies.get(p.body);
    if (!w || !body) continue;
    const chord = dir(p, w.chord ?? [1, 0, 0]);
    const normal = dir(p, w.normal ?? [0, 1, 0]);
    const span = norm(cross(chord, normal));
    const n = w.strips ?? 6;
    const centre = local(p, w.at ?? [0, 0, 0]);
    const sweep = Math.tan((w.sweepDeg ?? 0) * RAD);
    const dh = (w.dihedralDeg ?? 0) * RAD;
    const strips: Strip[] = [];
    for (let i = 0; i < n; i++) {
      const s = (-0.5 + (i + 0.5) / n) * w.span;
      const side = Math.sign(s);
      strips.push({
        at: add(
          add(add(centre, scale(span, s)), scale(chord, -Math.abs(s) * sweep)),
          scale(normal, Math.abs(s) * Math.tan(dh)),
        ),
        // A half tilted up toward its tip leans its normal in toward the fuselage.
        normal: norm(add(scale(normal, Math.cos(dh)), scale(span, -side * Math.sin(dh)))),
        area: w.area / n,
        flaps: [],
      });
    }
    wings.push({
      id: p.instance.id,
      body,
      params: w,
      chord,
      normal,
      strips,
      meanChord: w.area / w.span,
      alphaDeg: 0,
      stalled: 0,
      lift: 0,
    });
  }
  // Each surface covers the strips whose span position falls inside its own span.
  for (const c of spec.aero?.surfaces ?? []) {
    const sp = byId.get(c.part)!,
      wing = wings.find((x) => x.id === c.wing);
    if (!wing) continue;
    const surf = sp.def.surface!;
    const spanDir = norm(cross(wing.chord, wing.normal));
    const mid = dot(local(sp, [0, 0, 0]), spanDir);
    const chordTotal = wing.params.area / wing.params.span + surf.chord;
    const tau = flapEffectiveness(surf.chord / chordTotal);
    const cm = flapMoment(surf.chord / chordTotal);
    for (const st of wing.strips) {
      const s = dot(st.at, spanDir);
      if (Math.abs(s - mid) <= surf.span / 2 + 1e-6)
        st.flaps.push({
          tau,
          cm,
          servo: servo(c.servo),
          sign: c.sign,
          ratio: c.ratio,
          max: surf.maxDeflection,
        });
    }
  }

  const heads: RotorHeadState[] = [];
  for (const h of spec.aero?.rotorHeads ?? []) {
    const p = byId.get(h.part)!;
    const body = bodies.get(p.body)!;
    const motor = h.motor ? byId.get(h.motor) : undefined;
    heads.push({
      id: h.part,
      body,
      constants: rotorHeadConstants(p.def.rotorHead!),
      at: local(p, [0, 0, 0]),
      axis: dir(p, p.def.rotorHead!.axis ?? [0, 1, 0]),
      rollAxis: { x: 1, y: 0, z: 0 },
      pitchAxis: { x: 0, y: 0, z: 1 },
      speed: 0,
      drive: {
        input: motor ? linkInput(motor) : undefined,
        kv: motor ? (motor.def.brushless!.kv * 2 * Math.PI) / 60 : undefined,
        gear: h.gear,
      },
      servos: h.servos.map((s) => ({ ...s, servo: servo(s.servo) })),
      twist: h.ccw ? -1 : 1,
      tilt: [0, 0],
      collective: 0,
      thrust: 0,
    });
  }
  for (const [i, h] of (spec.aero?.rotorHeads ?? []).entries())
    if (h.from) heads[i]!.drive.from = heads.find((x) => x.id === h.from);

  const drag: DragPart[] = [];
  for (const p of placed)
    if (p.def.dragArea && bodies.get(p.body))
      drag.push({ body: bodies.get(p.body)!, at: local(p, [0, 0, 0]), area: p.def.dragArea });

  if (!wings.length && !heads.length && !drag.length) return undefined;
  return { wings, heads, drag };
}

/** Velocity of a body-frame point `r` of `body`, world frame. */
function pointVelocity(body: RigidBody, arm: V3): V3 {
  return add(body.linvel(), cross(body.angvel(), arm));
}

/** Supply without a battery: a 3S pack. */
const BENCH_VOLTS = 11.1;

/** The aero plugin; see the header. `servos` from buildAero are slewed here. */
export function aeroPlugin(
  model: { wings: WingState[]; heads: RotorHeadState[]; drag: DragPart[] },
  dt: number,
): WorldPlugin {
  const servos = new Set<AeroServo>();
  for (const w of model.wings)
    for (const s of w.strips) for (const f of s.flaps) servos.add(f.servo);
  for (const h of model.heads) for (const s of h.servos) servos.add(s.servo);
  // The heads' current from the last step: the motor plugin resets battery.current every step,
  // so without it the heads would never feel their own sag (flight.ts does the same).
  let headAmps = 0;
  return {
    name: "aero",
    beforeStep(w: World) {
      for (const s of servos) {
        const pulse = w.input(s.input, NaN);
        const target = Number.isNaN(pulse) ? 0 : servoTarget(s.params, pulse) - s.params.range / 2;
        s.angle = slew(s.angle, target, servoSpeed(s.params), dt);
      }
      const air = w.wind;
      for (const wing of model.wings) {
        const b = wing.body;
        const q = b.rotation(),
          t = b.translation();
        const c = rotate(q, wing.chord);
        let total = { x: 0, y: 0, z: 0 },
          where = { x: 0, y: 0, z: 0 },
          alpha = 0,
          stalled = 0,
          lift = 0;
        for (const st of wing.strips) {
          const arm = rotate(q, st.at);
          const at = add(t, arm);
          const rel = sub(air, pointVelocity(b, arm));
          let flap = 0,
            cm = 0;
          for (const f of st.flaps) {
            const d = Math.max(-f.max, Math.min(f.max, f.sign * f.ratio * f.servo.angle));
            flap += f.tau * d * RAD;
            cm += f.cm * d * RAD;
          }
          const n = rotate(q, st.normal);
          const r = stripForce(wing.params, st.area, rel, c, n, flap, RHO);
          // Separated flow pushes at mid-chord, a quarter chord behind the attached-flow centre.
          const cp = r.separated ? add(at, scale(c, -0.25 * wing.meanChord * r.separated)) : at;
          b.applyImpulseAtPoint(scale(r.force, dt), cp, true);
          if (cm) {
            // Nose-up moment is about the span axis c × n; a flap down (cm < 0) pushes it down.
            const m = 0.5 * RHO * r.speed * r.speed * st.area * wing.meanChord * cm;
            b.applyTorqueImpulse(scale(cross(c, n), m * dt), true);
          }
          total = add(total, r.force);
          where = add(where, at);
          alpha += r.alpha;
          lift += r.lift;
          if (r.stalled) stalled++;
        }
        const k = wing.strips.length;
        wing.alphaDeg = alpha / k / RAD;
        wing.stalled = stalled;
        wing.lift = lift;
        w.forces.set(wing.id, { at: scale(where, 1 / k), force: total });
      }
      for (const d of model.drag) {
        const b = d.body;
        const arm = rotate(b.rotation(), d.at);
        const rel = sub(air, pointVelocity(b, arm));
        const sp = Math.hypot(rel.x, rel.y, rel.z);
        if (sp < 1e-3) continue;
        b.applyImpulseAtPoint(
          scale(rel, 0.5 * RHO * d.area * sp * dt),
          add(b.translation(), arm),
          true,
        );
      }
      const bat = w.battery;
      const volts = bat ? bat.voltage(bat.current + headAmps) : BENCH_VOLTS;
      let amps = 0;
      for (const h of model.heads) {
        const c = h.constants;
        const target = h.drive.from
          ? h.drive.from.speed * h.drive.gear
          : Math.min(1, Math.max(0, w.input(h.drive.input!))) *
            h.drive.kv! *
            volts *
            ROTOR_LOAD_FACTOR *
            h.drive.gear;
        h.speed = headSpeedStep(c, h.speed, target, dt);
        let col = 0,
          roll = 0,
          pitch = 0;
        for (const s of h.servos) {
          col += s.collective * s.servo.angle;
          roll += s.roll * s.servo.angle;
          pitch += s.pitch * s.servo.angle;
        }
        h.collective = Math.max(c.collective[0], Math.min(c.collective[1], col)) * RAD;
        const lim = c.cyclic * RAD;
        const cmdRoll = Math.max(-lim, Math.min(lim, roll * RAD));
        const cmdPitch = Math.max(-lim, Math.min(lim, pitch * RAD));
        const b = h.body;
        const q = b.rotation();
        // Body rates in the body frame, about the head's tilt axes.
        const om = rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, b.angvel());
        h.tilt[0] = flapStep(c, h.speed, h.tilt[0], cmdRoll, dot(om, h.rollAxis), dt);
        h.tilt[1] = flapStep(c, h.speed, h.tilt[1], cmdPitch, dot(om, h.pitchAxis), dt);
        // The disc normal: the shaft axis turned by the two tilts (small angles).
        const local = norm(
          add(
            h.axis,
            add(
              scale(cross(h.rollAxis, h.axis), h.tilt[0]),
              scale(cross(h.pitchAxis, h.axis), h.tilt[1]),
            ),
          ),
        );
        const disc = rotate(q, local);
        const arm = rotate(q, h.at);
        const rel = sub(pointVelocity(b, arm), air);
        const climb = dot(rel, disc);
        const ip = sub(rel, scale(disc, climb));
        const inPlane = Math.hypot(ip.x, ip.y, ip.z);
        const f = rotorHeadForce(c, h.speed, h.collective, climb, inPlane, RHO);
        h.thrust = f.thrust;
        const force = scale(disc, f.thrust);
        b.applyImpulseAtPoint(scale(force, dt), add(b.translation(), arm), true);
        // Hub springs: moment toward the disc, about the tilt axes.
        const hub = add(
          scale(rotate(q, h.rollAxis), c.hubStiffness * h.tilt[0]),
          scale(rotate(q, h.pitchAxis), c.hubStiffness * h.tilt[1]),
        );
        // Shaft torque twists the frame the other way round: a clockwise rotor (seen from its
        // thrust side) turns the frame counter-clockwise, +axis.
        const twist = scale(rotate(q, h.axis), h.twist * f.torque);
        w.chassis.applyTorqueImpulse(scale(add(hub, twist), dt), true);
        w.forces.set(h.id, { at: add(b.translation(), arm), force });
        if (!h.drive.from) amps += volts > 0 ? f.power / (0.8 * volts) : 0;
      }
      headAmps = amps;
      if (bat && amps) bat.add(amps, dt);
    },
  };
}

/** Free axles with rolling resistance: each brakes with C_rr × its share of the weight. */
export function rollingPlugin(
  wheels: { body: RigidBody; parent: RigidBody; axis: V3; radius: number; crr: number }[],
  mass: number,
  gravity: number,
  dt: number,
): WorldPlugin {
  const share = (mass * gravity) / Math.max(1, wheels.length);
  return {
    name: "rolling",
    beforeStep() {
      for (const r of wheels) {
        const ax = rotate(r.parent.rotation(), r.axis);
        const rel = dot(sub(r.body.angvel(), r.parent.angvel()), ax);
        if (Math.abs(rel) < 1e-3) continue;
        // Torque C_rr·N·r against the spin, faded in below 2 rad/s so a stopped wheel does not
        // chatter back and forth.
        const t = r.crr * share * r.radius * Math.min(1, Math.abs(rel) / 2);
        const imp = scale(ax, -Math.sign(rel) * t * dt);
        r.body.applyTorqueImpulse(imp, true);
        r.parent.applyTorqueImpulse(scale(imp, -1), true);
      }
    },
  };
}
