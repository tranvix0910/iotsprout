import { flyingWing, helicopter450, quadPlane, trainerPlane } from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import { CIRCUIT, airfield, helipad, launchField } from "./sandboxes/airfield";
import { attitude } from "./telemetry";
import { inGoal, initPhysics, rotate, World, type WorldPlugin } from "./index";

/*
 * Aircraft in the world (T15.22) with autopilots written in TypeScript as world plugins: the
 * same loops the starters' sketches run (attitude PD on the servos, altitude and heading outer
 * loops), so these prove the airframes and the aero model before firmware is involved.
 */

beforeAll(() => initPhysics());

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Servo.h pulse for a surface command in degrees off centre. */
const us = (deg: number) => 544 + ((90 + deg) / 180) * (2400 - 544);
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const DEG = 180 / Math.PI;

/** Body-frame rates (x roll, y yaw, z pitch), rad/s. */
function rates(w: World) {
  const q = w.chassis.rotation();
  return rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, w.chassis.angvel());
}

/** Attitude hold on ailerons (servo1), elevator (servo2) and rudder (servo3). */
function surfaces(w: World, rollT: number, pitchT: number, rud = 0) {
  const a = attitude(w.chassis.rotation());
  const om = rates(w);
  const ele = clamp(2 * (pitchT - a.pitch) - 0.3 * om.z * DEG, -25, 25);
  const ail = clamp(1.2 * (rollT - a.roll) - 0.15 * om.x * DEG, -18, 18);
  w.setInput("servo1", us(ail));
  w.setInput("servo2", us(ele));
  w.setInput("servo3", us(clamp(0.5 * ail + rud, -25, 25)));
}

/** The trainer's circuit autopilot: take off, fly CIRCUIT, line up on z = 0, flare, roll out. */
function circuitPilot(log: string[]): WorldPlugin {
  let wp = 0,
    mode = "roll";
  return {
    name: "autopilot",
    beforeStep(w) {
      const p = w.chassis.translation(),
        v = w.chassis.linvel();
      const a = attitude(w.chassis.rotation());
      const om = rates(w);
      const sp = Math.hypot(v.x, v.z);
      let pitchT = 0,
        rollT = 0,
        thr = 1,
        rud = 0;
      const was = mode;
      if (mode === "roll") {
        rud = 2 * a.heading; // steer the nose wheel along the runway
        if (sp > 10) mode = "nav";
      }
      if (mode === "nav") {
        const [tx, tz, ty] = CIRCUIT[wp]!;
        if (Math.hypot(tx - p.x, tz - p.z) < 12) {
          if (wp < CIRCUIT.length - 1) wp++;
          else mode = "final";
        }
        const brg = Math.atan2(-(tz - p.z), tx - p.x) * DEG;
        pitchT = clamp(2 * (ty - p.y) - 2 * v.y, -8, 12);
        rollT = clamp(-0.8 * wrap(brg - a.heading), -20, 20);
        thr = clamp(0.55 + 0.15 * (12 - sp), 0.2, 1);
      }
      if (mode === "final") {
        // Aim 40 m ahead on the centre line; a 1:20 glide path to x = 0.
        const brg = Math.atan2(p.z, Math.max(p.x + 40, -60) - p.x) * DEG;
        rollT = clamp(-1.2 * wrap(brg - a.heading) + 0.3 * om.y * DEG, -25, 25);
        const want = Math.max(0.3, -p.x * 0.05);
        pitchT = clamp(2 * (want - p.y) - 2 * (v.y + sp * 0.05), -8, 8) + 0.15 * Math.abs(a.roll);
        thr = clamp(0.3 + 0.15 * (10 - sp), 0, 0.7);
        if (p.y < 0.9) mode = "flare";
      }
      if (mode === "flare") {
        thr = 0;
        pitchT = 5;
        rud = 2 * a.heading;
        if (p.y < 0.22 && sp < 6) mode = "rollout";
      }
      if (mode === "rollout") {
        thr = 0;
        rud = 2 * a.heading;
      }
      if (mode !== was) log.push(`${w.timeS.toFixed(1)} ${mode}`);
      w.setInput("esc1", thr);
      surfaces(w, rollT, pitchT, rud);
    },
  };
}

describe("wing model in the world", () => {
  it("the trainer takes off, flies the circuit and lands in the landing zone", () => {
    const log: string[] = [];
    const world = airfield();
    const w = new World(trainerPlane(), world, { plugins: [circuitPilot(log)] });
    const corners = CIRCUIT.map(() => false);
    let top = 0,
      airborneAt = -1;
    for (let i = 0; i < 75000; i++) {
      w.step();
      const p = w.chassis.translation();
      top = Math.max(top, p.y);
      if (airborneAt < 0 && p.y > 1) airborneAt = w.timeS;
      CIRCUIT.forEach(([x, z], k) => {
        if (Math.hypot(p.x - x, p.z - z) < 15 && corners.slice(0, k).every(Boolean))
          corners[k] = true;
      });
    }
    const p = w.chassis.translation(),
      v = w.chassis.linvel();
    const zone = w.spec.goals.find((g) => g.id === "landing")!;
    // Off the ground within 5 s of the brakes coming off, above 7 m in the circuit.
    expect(airborneAt).toBeGreaterThan(0);
    expect(airborneAt).toBeLessThan(5);
    expect(top).toBeGreaterThan(7);
    expect(corners, log.join(", ")).toEqual([true, true, true, true]);
    expect(log.map((l) => l.split(" ")[1])).toEqual(["nav", "final", "flare", "rollout"]);
    // Stopped on its wheels inside the zone, upright.
    expect(inGoal(zone, p.x, p.z)).toBe(true);
    expect(Math.hypot(v.x, v.z)).toBeLessThan(0.5);
    const a = attitude(w.chassis.rotation());
    expect(Math.abs(a.roll)).toBeLessThan(5);
  }, 120_000);

  it("stalls above the stall angle: full up elevator at low power drops the nose and the lift", () => {
    const w = new World(trainerPlane({ gps: false }), airfield(12, 40));
    w.setInput("esc1", 0.2);
    const samples: { alpha: number; stalled: number; lift: number }[] = [];
    for (let i = 0; i < 6000; i++) {
      // Level for a second, then the stick fully back.
      if (i < 1000) surfaces(w, 0, 2);
      else {
        w.setInput("servo1", us(0));
        w.setInput("servo2", us(25));
      }
      w.step();
      const wing = w.wings.find((x) => x.id === "wing")!;
      samples.push({ alpha: wing.alphaDeg, stalled: wing.stalled, lift: wing.lift });
    }
    const level = samples[900]!;
    expect(level.stalled).toBe(0);
    expect(level.alpha).toBeLessThan(10);
    // Some strip stalls, and every strip that stalls is past 15° (+ the wing's 2° incidence
    // is in the body, so the strip sees the body α plus its own).
    const first = samples.findIndex((s) => s.stalled > 0);
    expect(first).toBeGreaterThan(1000);
    expect(samples[first]!.alpha).toBeGreaterThan(14);
    // Attached flow never exceeds the stall angle; the peak lift comes before the stall.
    for (const s of samples) if (s.stalled === 0) expect(s.alpha).toBeLessThan(15.5);
    const peak = Math.max(...samples.slice(1000, first + 1).map((s) => s.lift));
    const after = samples.slice(first, first + 1500);
    expect(Math.min(...after.map((s) => s.lift))).toBeLessThan(0.8 * peak);
  }, 60_000);

  it("a wing at a fixed speed: lift grows with α to the stall and falls after it", () => {
    // A strip test inside the world: the trainer held in a 12 m/s wind at fixed pitch.
    const lifts: number[] = [];
    for (const deg of [0, 5, 10, 13, 16, 20, 25]) {
      const w = new World(trainerPlane({ gps: false }), {
        ...airfield(),
        gravity: 0,
        wind: { velocity: [-12, 0, 0] },
        spawn: { position: [0, 0], heading: 0, elevation: 20 },
      });
      const half = (deg * Math.PI) / 360;
      w.chassis.setRotation({ x: 0, y: 0, z: Math.sin(half), w: Math.cos(half) }, true);
      // The wind reaches the aero model from the second step on (the flight plugin sets it).
      w.step();
      w.step();
      lifts.push(w.wings.find((x) => x.id === "wing")!.lift);
    }
    // Rises up to the stall (the wing's +2° incidence: stall at 13° of body pitch)...
    expect(lifts[1]!).toBeGreaterThan(lifts[0]!);
    expect(lifts[2]!).toBeGreaterThan(lifts[1]!);
    expect(lifts[3]!).toBeGreaterThan(lifts[2]!);
    // ...then falls.
    expect(lifts[5]!).toBeLessThan(lifts[3]!);
    expect(lifts[6]!).toBeLessThan(0.8 * lifts[3]!);
  });

  it("the trainer glides stably hands-off (pitch stability from the tail)", () => {
    const w = new World(trainerPlane({ gps: false }), airfield(13, 30));
    for (const s of ["servo1", "servo2", "servo3"]) w.setInput(s, us(0));
    const pitch: number[] = [];
    for (let i = 0; i < 10000; i++) {
      w.step();
      pitch.push(attitude(w.chassis.rotation()).pitch);
    }
    // It settles into a gentle glide: no tumble, the angle of attack near trim.
    expect(Math.max(...pitch.map(Math.abs))).toBeLessThan(15);
    expect(w.wings[0]!.stalled).toBe(0);
    expect(w.chassis.translation().y).toBeGreaterThan(5);
  });

  it("the flying wing climbs and circles on elevon mixing; reversed roll mixing spirals", () => {
    const fly = (rollSign: number) => {
      const w = new World(flyingWing({ gps: false }), launchField(), {
        plugins: [
          {
            name: "elevons",
            beforeStep(w) {
              const p = w.chassis.translation(),
                v = w.chassis.linvel();
              const a = attitude(w.chassis.rotation());
              const om = rates(w);
              const sp = Math.hypot(v.x, v.y, v.z);
              const rollT = w.timeS > 6 ? -20 : 0;
              const pitchT =
                clamp(1.0 * (12 - p.y) - 1.5 * v.y, -6, 8) -
                clamp(3 * (9 - sp), 0, 12) +
                0.15 * Math.abs(a.roll);
              const pitch = clamp(1.0 * (pitchT - a.pitch) - 0.15 * om.z * DEG, -20, 20);
              const roll = clamp(1.0 * (rollT - a.roll) - 0.15 * om.x * DEG, -15, 15);
              // Past 90° lifts an elevon's trailing edge: both up pitch the nose up; the left
              // one down and the right one up roll right.
              w.setInput("servo1", us(pitch - rollSign * roll));
              w.setInput("servo2", us(pitch + rollSign * roll));
              w.setInput("esc1", 0.65);
            },
          },
        ],
      });
      let minY = Infinity,
        turned = 0,
        last = 0;
      for (let i = 0; i < 30000; i++) {
        w.step();
        const a = attitude(w.chassis.rotation());
        if (i > 8000) minY = Math.min(minY, w.chassis.translation().y);
        if (i > 6000) turned += wrap(a.heading - last);
        last = a.heading;
      }
      return { minY, turned };
    };
    const good = fly(1);
    expect(good.minY).toBeGreaterThan(5);
    // A left bank turns it left (heading up) through more than a full circle.
    expect(good.turned).toBeGreaterThan(360);
    const bad = fly(-1);
    expect(bad.minY).toBeLessThan(1);
  }, 60_000);
});

describe("rotor head model in the world", () => {
  /** Hover-at-a-height controller for the 450 heli (CCPM mixing written out). */
  function heliPilot(target: (t: number) => number, tailSign = 1): WorldPlugin {
    let iAlt = 0,
      iYaw = 0;
    return {
      name: "heli",
      beforeStep(w) {
        const p = w.chassis.translation(),
          v = w.chassis.linvel();
        const a = attitude(w.chassis.rotation());
        const om = rates(w);
        const t = w.timeS;
        const e = target(t) - p.y;
        iAlt = clamp(iAlt + e * 0.001, -2, 2);
        const col = t < 3 ? 0 : clamp(4 + 6 * e - 4 * v.y + 3 * iAlt, -6, 12);
        const roll = clamp(-0.15 * a.roll - 0.05 * om.x * DEG, -6, 6);
        const pitch = clamp(-0.15 * a.pitch - 0.05 * om.z * DEG, -6, 6);
        iYaw = clamp(iYaw + om.y * DEG * 0.001, -50, 50);
        const tail = clamp(3 + tailSign * (0.3 * om.y * DEG + 0.4 * iYaw), -20, 20);
        // Blade pitch per servo degree: collective k/3 each, roll ±k/2, pitch k/3, k/3, −2k/3.
        const k = 0.5;
        const sCol = col / k,
          sRoll = roll / k,
          sPitch = pitch / (2 * k);
        w.setInput("servo1", us(sCol + sRoll + sPitch));
        w.setInput("servo2", us(sCol - sRoll + sPitch));
        w.setInput("servo3", us(sCol - 2 * sPitch));
        w.setInput("servo4", us(tail / 0.5));
        w.setInput("esc1", t < 0.5 ? 0 : 0.75);
      },
    };
  }

  it("the helicopter spools up, hovers at 1 m with its tail holding the heading, and lands", () => {
    const w = new World(helicopter450(), helipad(), {
      plugins: [heliPilot((t) => (t < 3 ? 0 : t < 15 ? 1 : 0))],
    });
    let worst = 0,
      heading = 0;
    for (let i = 0; i < 20000; i++) {
      w.step();
      const y = w.chassis.translation().y;
      const a = attitude(w.chassis.rotation());
      if (i > 6000 && i < 15000) {
        worst = Math.max(worst, Math.abs(y - 1));
        heading = Math.max(heading, Math.abs(a.heading));
      }
    }
    const head = w.rotorHeads.find((h) => h.id === "head")!;
    // 2300 rpm head speed through the 150:13 gear.
    expect(head.speed * (60 / (2 * Math.PI))).toBeGreaterThan(2000);
    expect(worst).toBeLessThan(0.15);
    expect(heading).toBeLessThan(5);
    expect(w.chassis.translation().y).toBeLessThan(0.15);
  }, 60_000);

  it("the head speed sags with the pack under its own current", () => {
    const w = new World(helicopter450(), helipad(), {
      plugins: [{ name: "esc", beforeStep: (x) => x.setInput("esc1", 0.8) }],
    });
    w.run(5000); // the head spools up with a 0.6 s time constant
    const h = w.rotorHeads.find((x) => x.id === "head")!;
    const bat = w.battery!;
    const perVolt = 0.8 * h.drive.kv! * 0.8 * h.drive.gear; // duty × kv × load factor × gear
    // Settled on the voltage under load, I·R_internal below the open-circuit voltage.
    expect(bat.current).toBeGreaterThan(1);
    expect(bat.voltage()).toBeLessThan(bat.voltage(0) - 0.1);
    expect(h.speed / perVolt).toBeCloseTo(bat.voltage(), 2);
    w.free();
  }, 60_000);

  it("without the tail rotor's feedback the main rotor's torque spins the body", () => {
    const w = new World(helicopter450(), helipad(), {
      plugins: [heliPilot((t) => (t < 3 ? 0 : 1), 0)],
    });
    w.run(4000);
    // Hold the tail at zero pitch: the twist of the main rotor turns the nose.
    w.setInput("servo4", us(0));
    const spin: number[] = [];
    for (let i = 0; i < 4000; i++) {
      w.step();
      spin.push(rates(w).y * DEG);
    }
    expect(Math.max(...spin.map(Math.abs))).toBeGreaterThan(30);
  }, 60_000);
});

describe("hybrid VTOL", () => {
  it("takes off as a quad, accelerates on the pusher and flies on the wing with the lift motors off", () => {
    const MIX: Record<string, [number, number, number]> = {
      esc1: [-1, 1, -1],
      esc2: [-1, -1, 1],
      esc3: [1, -1, -1],
      esc4: [1, 1, 1],
    };
    let iAlt = 0,
      sp: number | undefined,
      mode = "hover";
    const log: { t: number; mode: string; y: number; v: number; lift: number }[] = [];
    const pilot: WorldPlugin = {
      name: "vtol",
      beforeStep(w) {
        const p = w.chassis.translation(),
          v = w.chassis.linvel();
        const a = attitude(w.chassis.rotation());
        const om = rates(w);
        const fwd = Math.hypot(v.x, v.z);
        if (mode === "hover" && w.timeS > 8) mode = "transition";
        if (mode === "transition" && fwd > 13) mode = "wing";
        sp ??= p.y;
        const step = clamp(8 - sp, -0.0015, 0.0015);
        sp += step;
        const e = sp - p.y;
        iAlt = clamp(iAlt + e * 0.001, -1, 1);
        const thr = 0.55 + 0.25 * e + 0.3 * (step / 0.001 - v.y) + 0.2 * iAlt;
        let pusher = 0,
          share = 1;
        if (mode === "transition") {
          pusher = 1;
          // The quad hands the weight over to the wing as speed builds.
          share = clamp(1 - (fwd - 4) / 9, 0, 1);
        }
        if (mode === "wing") {
          pusher = clamp(0.6 + 0.15 * (14 - fwd), 0.2, 1);
          share = 0;
        }
        const r = 0.012 * -a.roll - 0.0016 * om.x * DEG;
        const pq = 0.012 * -a.pitch - 0.0016 * om.z * DEG;
        const y = -0.004 * om.y * DEG;
        for (const [esc, [mr, mp, my]] of Object.entries(MIX))
          w.setInput(esc, share > 0 ? clamp(share * thr + mr * r + mp * pq + my * y, 0, 1) : 0);
        w.setInput("esc5", pusher);
        const pitchWant = mode === "wing" ? clamp(1.5 * (8 - p.y) - 1.5 * v.y, -6, 10) : 0;
        w.setInput("servo1", us(clamp(0.8 * -a.roll - 0.15 * om.x * DEG, -15, 15)));
        w.setInput("servo2", us(clamp(2 * (pitchWant - a.pitch) - 0.3 * om.z * DEG, -25, 25)));
        if (w.steps % 500 === 0)
          log.push({ t: w.timeS, mode, y: p.y, v: fwd, lift: w.wings[0]!.lift });
      },
    };
    const w = new World(quadPlane(), airfield(), { plugins: [pilot] });
    w.run(25000);
    const at = (t: number) => log.find((l) => l.t >= t)!;
    // Hovering at 8 m with almost no forward speed.
    expect(at(7).y).toBeGreaterThan(7.5);
    expect(at(7).v).toBeLessThan(1.5);
    expect(at(7).mode).toBe("hover");
    // Transition done within 6 s and on the wing after that, at height, the lift motors off.
    const wingAt = log.find((l) => l.mode === "wing")!;
    expect(wingAt.t).toBeLessThan(14);
    for (const l of log.filter((l) => l.t > wingAt.t + 1)) {
      expect(l.y).toBeGreaterThan(6.5);
      expect(l.lift).toBeGreaterThan(10);
    }
    for (const r of w.rotors.filter((r) => r.input !== "esc5")) expect(r.thrust).toBeLessThan(1e-6);
  }, 60_000);
});
