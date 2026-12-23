/**
 * World rules (T15.12): every rule passes a reference run and fails a wrong one. The runs drive
 * the robot with scripted actuator inputs or a small controller plugin, so each test checks the
 * rule itself; lesson tests (packages/content) grade compiled sketches through the same probes.
 */
import {
  PLOTTER,
  cartPendulum,
  robotSpec,
  rockerBogie,
  rov,
  twinBoat,
  twoDofArm,
  twoWheelCar,
  xyPlotter,
  type RobotSpecInput,
} from "@iotsprout/robot";
import {
  diveTank,
  followTrack,
  marsTerrain,
  pool,
  type InputEvent,
  type WorldPlugin,
  type WorldSpecInput,
} from "@iotsprout/world";
import { describe, expect, it } from "vitest";
import { checkWorld, type WorldCheck } from "./world";

const both = (duty: number, step = 0): InputEvent[] => [
  { step, id: "left", value: duty },
  { step, id: "right", value: duty },
];
const room = (extra: Partial<WorldSpecInput> = {}): WorldSpecInput => ({
  version: 1,
  floor: { kind: "flat", size: [6, 6] },
  spawn: { position: [0, 0], heading: 0 },
  ...extra,
});
const car = twoWheelCar();

async function one(c: Omit<WorldCheck, "rules"> & { rule: unknown }) {
  const r = await checkWorld({ ...c, rules: [c.rule] });
  return r.results[0]!;
}

/** Steers the 2WD car toward a floor point (x, z) at a fixed duty: a pure-pursuit stand-in. */
function steerTo(points: [number, number][], duty = 0.6, gain = 1.5): WorldPlugin {
  let i = 0;
  return {
    name: "steer",
    beforeStep(w) {
      const t = w.chassis.translation();
      const q = w.chassis.rotation();
      let [x, z] = points[i]!;
      if (Math.hypot(x - t.x, z - t.z) < 0.08 && i < points.length - 1) [x, z] = points[++i]!;
      // Heading 0 faces +x; positive headings turn left (toward −z).
      const heading = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
      const want = Math.atan2(-(z - t.z), x - t.x);
      let err = want - heading;
      err = Math.atan2(Math.sin(err), Math.cos(err));
      const turn = Math.max(-0.5, Math.min(0.5, gain * err));
      // Turning left (positive error) slows the left wheel.
      w.setInput("left", duty - turn);
      w.setInput("right", duty + turn);
    },
  };
}

/** A test force that holds a robot's chassis at `altitude` m with a PD loop (a flight-controller stand-in). */
const holdAt = (altitude: number): WorldPlugin => ({
  name: "hold",
  beforeStep(w) {
    const b = w.chassis;
    let mass = 0;
    for (const r of w.robotBodies) mass += r.mass();
    const y = b.translation().y,
      v = b.linvel().y;
    b.resetForces(true);
    b.addForce({ x: 0, y: mass * (9.81 + 40 * (altitude - y) - 12 * v), z: 0 }, true);
  },
});
/** Drives a guest robot at a fixed duty on both wheels. */
const drive = (duty: number): WorldPlugin => ({
  name: "drive",
  beforeStep(w) {
    w.setInput("left", duty);
    w.setInput("right", duty);
  },
});

describe("world rules", { timeout: 30_000 }, () => {
  it("reachZone: driving into the zone passes, stopping short fails", async () => {
    const world = room({ goals: [{ id: "goal", center: [0.6, 0], radius: 0.1 }] });
    const rule = { type: "reachZone", zone: "goal", stay: true };
    // Full speed is about 0.68 m/s; brake (duty 0) after 1 s.
    const reached = await one({
      robot: car,
      world,
      rule,
      ms: 2500,
      inputs: [...both(1), ...both(0, 900)],
    });
    expect(reached.passed, reached.reason).toBe(true);
    const short = await one({
      robot: car,
      world,
      rule,
      ms: 2500,
      inputs: [...both(1), ...both(0, 400)],
    });
    expect(short.passed).toBe(false);
    expect(short.reason).toContain("never reached");
    // Driving straight through the zone reaches it but does not stay.
    const through = await one({ robot: car, world, rule, ms: 2500, inputs: both(1) });
    expect(through.passed).toBe(false);
    expect(through.reason).toContain("did not stay");
    const passBy = await one({
      robot: car,
      world,
      rule: { ...rule, stay: false },
      ms: 2500,
      inputs: both(1),
    });
    expect(passBy.passed, passBy.reason).toBe(true);
    const missing = await one({
      robot: car,
      world,
      rule: { type: "reachZone", zone: "nope" },
      ms: 10,
    });
    expect(missing.reason).toContain('no goal zone "nope"');
  });

  it("withinTime: fast enough passes, too slow fails", async () => {
    const world = room({ goals: [{ id: "goal", center: [0.6, 0], radius: 0.1 }] });
    const rule = { type: "withinTime", zone: "goal", maxMs: 1500 };
    const fast = await one({ robot: car, world, rule, ms: 3000, inputs: both(1) });
    expect(fast.passed, fast.reason).toBe(true);
    const slow = await one({ robot: car, world, rule, ms: 3000, inputs: both(0.35) });
    expect(slow.passed).toBe(false);
    expect(slow.reason).toMatch(/later than 1\.50 s|never reached/);
    const early = await one({
      robot: car,
      world,
      rule: { ...rule, minMs: 1400 },
      ms: 3000,
      inputs: both(1),
    });
    expect(early.passed).toBe(false);
    expect(early.reason).toContain("before 1.40 s");
  });

  it("noCollision: stopping before the wall passes, driving into it fails", async () => {
    const world = room({
      walls: [{ from: [0.5, -1], to: [0.5, 1], height: 0.1, thickness: 0.02 }],
    });
    const rule = { type: "noCollision" };
    const careful = await one({
      robot: car,
      world,
      rule,
      ms: 2000,
      inputs: [...both(1), ...both(0, 300)],
    });
    expect(careful.passed, careful.reason).toBe(true);
    const crash = await one({ robot: car, world, rule, ms: 2000, inputs: both(1) });
    expect(crash.passed).toBe(false);
    expect(crash.reason).toContain("hit something");
  });

  it("noCollision: driving up a ramp is not a collision", async () => {
    const world = room({ ramps: [{ position: [0.6, 0], length: 0.6, width: 0.5, height: 0.05 }] });
    const r = await checkWorld({
      robot: car,
      world,
      rules: [{ type: "noCollision" }, { type: "maxTilt", maxDeg: 2 }],
      ms: 1500,
      inputs: both(1),
    });
    expect(r.results[0]!.passed, r.results[0]!.reason).toBe(true);
    // It did climb: the 5 cm over 60 cm slope (4.8°) tilts the car.
    expect(r.results[1]!.passed).toBe(false);
  });

  it("followLine: steering along the line passes, driving straight off it fails", async () => {
    const line = {
      points: [
        [0, 0],
        [0.5, 0],
        [1, 0.3],
        [1.5, 0.6],
      ] as [number, number][],
      width: 0.02,
    };
    const world = room({ floor: { kind: "flat", size: [6, 6], lines: [line] } });
    const rule = { type: "followLine", tolerance: 0.04, minShare: 0.85 };
    const follow = await one({
      robot: car,
      world,
      rule,
      ms: 2800,
      plugins: [steerTo(line.points.slice(1))],
    });
    expect(follow.passed, follow.reason).toBe(true);
    const straight = await one({ robot: car, world, rule, ms: 2800, inputs: both(0.6) });
    expect(straight.passed).toBe(false);
    expect(straight.reason).toContain("on the line only");
    const parked = await one({ robot: car, world, rule, ms: 500 });
    expect(parked.reason).toContain("moved only");
  });

  it("pathError: tracking the path passes, cutting the corner fails", async () => {
    const path: [number, number][] = [
      [0, 0],
      [0.6, 0],
      [0.6, -0.6],
    ];
    const rule = { type: "pathError", path, maxMean: 0.05, maxError: 0.15 };
    const tracked = await one({
      robot: car,
      world: room(),
      rule,
      ms: 3000,
      plugins: [steerTo(path.slice(1), 0.4, 3)],
    });
    expect(tracked.passed, tracked.reason).toBe(true);
    const cut = await one({
      robot: car,
      world: room(),
      rule,
      ms: 3000,
      plugins: [steerTo([[0.6, -0.6]], 0.4, 3)],
    });
    expect(cut.passed).toBe(false);
  });

  it("maxTilt: driving on the flat passes, tipping over a ramp edge fails", async () => {
    const rule = { type: "maxTilt", maxDeg: 10 };
    const flat = await one({ robot: car, world: room(), rule, ms: 1500, inputs: both(1) });
    expect(flat.passed, flat.reason).toBe(true);
    // A steep, short wedge: the car climbs on one side and tilts.
    const world = room({
      ramps: [{ position: [0.4, -0.06], length: 0.3, width: 0.08, height: 0.06, heading: 0 }],
    });
    const tipped = await one({ robot: car, world, rule, ms: 1500, inputs: both(1) });
    expect(tipped.passed, tipped.reason).toBe(false);
    expect(tipped.reason).toContain("tilted");
  });

  it("holdHeading: driving straight passes, spinning on the spot fails", async () => {
    const rule = { type: "holdHeading", heading: 0, tolerance: 5, fromMs: 0 };
    const straight = await one({ robot: car, world: room(), rule, ms: 1500, inputs: both(0.8) });
    expect(straight.passed, straight.reason).toBe(true);
    const spin = await one({
      robot: car,
      world: room(),
      rule,
      ms: 1500,
      inputs: [
        { step: 0, id: "left", value: -0.8 },
        { step: 0, id: "right", value: 0.8 },
      ],
    });
    expect(spin.passed).toBe(false);
    expect(spin.reason).toMatch(/heading was .* off 0°/);
    // Headings wrap: a target of 180° is met by a robot facing −180°, and spawn heading 180 is it.
    const back = await one({
      robot: car,
      world: room({ spawn: { position: [0, 0], heading: 180 } }),
      rule: { ...rule, heading: -180 },
      ms: 500,
    });
    expect(back.passed, back.reason).toBe(true);
  });

  it("maxTilt on a body: a cart-pole rod held up passes, a free one falls and fails", async () => {
    const rule = { type: "maxTilt", maxDeg: 10, body: "rod", fromMs: 100 };
    const world = {
      version: 1 as const,
      floor: { kind: "flat" as const, size: [6, 2] as [number, number] },
    };
    // A PD controller in TypeScript: drive the cart under the rod.
    const pd: WorldPlugin = {
      name: "pd",
      beforeStep(w) {
        if (w.steps % 5) return;
        const cart = w.bodies.get("cart")!,
          rod = w.bodies.get("rod")!;
        const q = rod.rotation();
        const tip = 2 * Math.atan2(-q.z, q.w); // rod angle about −z, forward positive
        const rate = -(rod.angvel().z - cart.angvel().z);
        const x = cart.translation().x,
          v = cart.linvel().x;
        const u = (60 * (tip * 57.3) + 6 * (rate * 57.3) + 100 * x + 200 * v) / 255;
        w.setInput("tb1:A", Math.max(-1, Math.min(1, u)));
      },
    };
    const held = await one({ robot: cartPendulum(), world, rule, ms: 3000, plugins: [pd] });
    expect(held.passed, held.reason).toBe(true);
    const free = await one({ robot: cartPendulum(), world, rule, ms: 3000 });
    expect(free.passed).toBe(false);
    expect(free.reason).toMatch(/"rod" tilted/);
    const none = await one({
      robot: cartPendulum(),
      world,
      rule: { ...rule, body: "pole" },
      ms: 10,
    });
    expect(none.reason).toContain('no body "pole"');
  });

  it("holdAltitude, hover: a held body passes, a dropped one fails", async () => {
    // A test force holds the car 0.5 m up with a PD loop (a stand-in for a flight controller).
    const lift = (on: boolean): WorldPlugin => ({
      name: "lift",
      beforeStep(w) {
        const b = w.chassis;
        const y = b.translation().y,
          v = b.linvel().y;
        let mass = 0;
        for (const r of w.robotBodies) mass += r.mass();
        const f = on ? mass * (9.81 + 40 * (0.5 - y) - 12 * v) : 0;
        b.resetForces(true);
        b.addForce({ x: 0, y: f, z: 0 }, true);
      },
    });
    const rules = [
      { type: "holdAltitude", altitude: 0.5, tolerance: 0.05, fromMs: 2000 },
      { type: "hover", altitude: 0.5, tolerance: 0.05, radius: 0.1, fromMs: 2000 },
    ];
    const held = await checkWorld({
      robot: car,
      world: room(),
      rules,
      ms: 3500,
      plugins: [lift(true)],
    });
    expect(held.results.map((r) => r.reason)).toHaveLength(2);
    expect(held.passed, held.results.map((r) => r.reason).join("; ")).toBe(true);
    const dropped = await checkWorld({
      robot: car,
      world: room(),
      rules,
      ms: 3500,
      plugins: [lift(false)],
    });
    expect(dropped.results.every((r) => !r.passed)).toBe(true);
  });

  it("hover: drifting away fails even at the right height", async () => {
    const world = room();
    const drift: WorldPlugin = {
      name: "drift",
      beforeStep(w) {
        const b = w.chassis;
        let mass = 0;
        for (const r of w.robotBodies) mass += r.mass();
        const y = b.translation().y,
          v = b.linvel().y;
        b.resetForces(true);
        b.addForce({ x: mass * 0.5, y: mass * (9.81 + 40 * (0.5 - y) - 12 * v), z: 0 }, true);
      },
    };
    const r = await one({
      robot: car,
      world,
      rule: { type: "hover", altitude: 0.5, tolerance: 0.1, radius: 0.1, fromMs: 1500 },
      ms: 3000,
      plugins: [drift],
    });
    expect(r.passed).toBe(false);
    expect(r.reason).toContain("drifted");
  });

  it("passGates: gates in order pass, a missed or out-of-order gate fails", async () => {
    const world = room({
      gates: [
        { id: "g1", center: [0.4, 0], heading: 0, width: 0.3, height: 0.2 },
        { id: "g2", center: [0.9, 0], heading: 0, width: 0.3, height: 0.2 },
        { id: "far", center: [0.9, 1], heading: 0, width: 0.3, height: 0.2 },
      ],
    });
    const ms = 2200;
    const inOrder = await one({
      robot: car,
      world,
      rule: { type: "passGates", gates: ["g1", "g2"] },
      ms,
      inputs: both(0.8),
    });
    expect(inOrder.passed, inOrder.reason).toBe(true);
    const reversed = await one({
      robot: car,
      world,
      rule: { type: "passGates", gates: ["g2", "g1"] },
      ms,
      inputs: both(0.8),
    });
    expect(reversed.passed).toBe(false);
    expect(reversed.reason).toContain("next gate in order");
    const missed = await one({
      robot: car,
      world,
      rule: { type: "passGates", gates: ["far"], ordered: false },
      ms,
      inputs: both(0.8),
    });
    expect(missed.passed).toBe(false);
  });

  it("servoAngle: a servo commanded to 45° passes, one left at 90° fails", async () => {
    const arm = twoDofArm();
    const world: WorldSpecInput = { version: 1 };
    const rule = { type: "servoAngle", joint: "shoulder", angle: 45, tolerance: 4 };
    // MG996R: 500–2500 µs over 180°, so 45° is 1000 µs. Inputs are by joint id (no input set).
    const moved = await one({
      robot: arm,
      world,
      rule,
      ms: 1500,
      inputs: [{ step: 0, id: "shoulder", value: 1000 }],
    });
    expect(moved.passed, moved.reason).toBe(true);
    const still = await one({
      robot: arm,
      world,
      rule,
      ms: 1500,
      inputs: [{ step: 0, id: "shoulder", value: 1500 }],
    });
    expect(still.passed).toBe(false);
    expect(still.reason).toMatch(/at 9\d\.\d°|at 8\d\.\d°/);
  });

  it("objectInZone: pushing the box into the zone passes, missing it fails", async () => {
    const world = room({
      movables: [
        { id: "box", shape: "box", size: [0.06, 0.06, 0.06], position: [0.3, 0.03, 0], mass: 0.05 },
      ],
      goals: [{ id: "bay", center: [0.8, 0], halfSize: [0.12, 0.2] }],
    });
    const rule = { type: "objectInZone", object: "box", zone: "bay" };
    const pushed = await one({
      robot: car,
      world,
      rule,
      ms: 2500,
      inputs: [...both(0.5), ...both(0, 2000)],
    });
    expect(pushed.passed, pushed.reason).toBe(true);
    const missed = await one({
      robot: car,
      world,
      rule,
      ms: 2500,
      inputs: [...both(0.5), ...both(0, 500)],
    });
    expect(missed.passed).toBe(false);
    expect(missed.reason).toContain("outside");
  });

  it("drawingMatches: drawing the target line passes, drawing elsewhere fails", async () => {
    const target: [number, number][] = [
      [0, 0],
      [0.5, 0],
    ];
    const pen = { input: "pen", threshold: 1500, down: "below" };
    const rule = {
      type: "drawingMatches",
      target,
      tolerance: 0.03,
      minPrecision: 0.9,
      minCoverage: 0.9,
      pen,
    };
    // Pen down (1000 µs) while driving 0.5 m, then up and on.
    const good = await one({
      robot: car,
      world: room(),
      rule,
      ms: 1500,
      inputs: [
        { step: 0, id: "pen", value: 1000 },
        ...both(0.6),
        { step: 1150, id: "pen", value: 2000 },
      ],
    });
    expect(good.passed, good.reason).toBe(true);
    // Spinning on the spot draws a dot, not the line.
    const bad = await one({
      robot: car,
      world: room(),
      rule,
      ms: 1500,
      inputs: [
        { step: 0, id: "pen", value: 1000 },
        { step: 0, id: "left", value: -0.6 },
        { step: 0, id: "right", value: 0.6 },
      ],
    });
    expect(bad.passed).toBe(false);
    expect(bad.reason).toMatch(/is on the target shape|covers only/);
    // Drawing past the end of the target: all of the target is covered, half the ink is off it.
    const tooLong = await one({
      robot: car,
      world: room(),
      rule,
      ms: 2600,
      inputs: [{ step: 0, id: "pen", value: 1000 }, ...both(0.6)],
    });
    expect(tooLong.passed).toBe(false);
    expect(tooLong.reason).toContain("is on the target shape");
    // Lifting the pen halfway: every mark is on the target, but it covers only part of it.
    const half = await one({
      robot: car,
      world: room(),
      rule,
      ms: 1500,
      inputs: [
        { step: 0, id: "pen", value: 1000 },
        ...both(0.6),
        { step: 650, id: "pen", value: 2000 },
      ],
    });
    expect(half.passed).toBe(false);
    expect(half.reason).toContain("covers only");
    const up = await one({ robot: car, world: room(), rule, ms: 500, inputs: both(0.6) });
    expect(up.reason).toContain("never drew");
  });

  it("stayAfloat, depthHold: a boat floats, a car sinks, a ROV holds the depth it is pushed to", async () => {
    // The hull models of T15.23 and T15.24: a catamaran floats in the pool, a car sinks.
    const water = pool();
    const afloat = await one({
      robot: twinBoat(),
      world: water,
      rule: { type: "stayAfloat" },
      ms: 3000,
    });
    expect(afloat.passed, afloat.reason).toBe(true);
    const sunk = await one({ robot: car, world: water, rule: { type: "stayAfloat" }, ms: 3000 });
    expect(sunk.passed).toBe(false);
    expect(sunk.reason).toContain("sank");
    // The ROV with its vertical thrusters at 30% sinks steadily: it passes a 0.5 m hold early
    // on only if it is there, and fails one at 1 m.
    const down: InputEvent[] = [
      { step: 0, id: "escVL", value: 0.3 },
      { step: 0, id: "escVR", value: 0.3 },
    ];
    const rule = { type: "depthHold", depth: 1, tolerance: 0.05, fromMs: 3000, toMs: 4000 };
    const passing = await one({ robot: rov(), world: diveTank(), rule, ms: 4000, inputs: down });
    expect(passing.passed).toBe(false);
    expect(passing.reason).toMatch(/depth was .* off 1 m/);
    // At rest it floats just under the surface: a 0 m hold within 10 cm passes.
    const awash = await one({
      robot: rov(),
      world: diveTank(),
      rule: { type: "depthHold", depth: 0, tolerance: 0.1, fromMs: 2000 },
      ms: 4000,
    });
    expect(awash.passed, awash.reason).toBe(true);
    const dry = await one({ robot: car, world: room(), rule: { type: "stayAfloat" }, ms: 10 });
    expect(dry.reason).toContain("no water");
  });

  it("batteryLeft: a short drive passes, a long stall fails", async () => {
    // Two TT motors pushing against a wall draw about 1.2 A together: 1 mAh per 3 s. A 2 mAh
    // pack loses half its charge in that time, a 2000 mAh pack almost nothing.
    const small = (capacity: number): RobotSpecInput =>
      twoWheelCar({ chemistry: "nimh", cells: 4, capacity, internalResistance: 0.1 });
    const rule = { type: "batteryLeft", minPercent: 80 };
    const walls = room({
      walls: [{ from: [0.12, -1], to: [0.12, 1], height: 0.1, thickness: 0.02 }],
    });
    const fine = await one({ robot: small(2000), world: walls, rule, ms: 3000, inputs: both(1) });
    expect(fine.passed, fine.reason).toBe(true);
    const flat = await one({ robot: small(2), world: walls, rule, ms: 3000, inputs: both(1) });
    expect(flat.passed).toBe(false);
    expect(flat.reason).toContain("battery is left");
    const none = await one({
      robot: robotSpec.parse({ ...car, battery: undefined }),
      world: room(),
      rule,
      ms: 10,
    });
    expect(none.reason).toContain("no battery");
  });

  it("coverage: sweeping back and forth passes, one straight pass fails", async () => {
    // A 0.6 × 0.4 m zone; the car's 8.5 cm footprint covers a 17 cm strip per pass.
    const world = room({ goals: [{ id: "floor", center: [0.3, 0], halfSize: [0.3, 0.2] }] });
    const rule = { type: "coverage", zone: "floor", minShare: 0.8 };
    const lanes: [number, number][] = [];
    for (const z of [-0.15, -0.05, 0.05, 0.15]) lanes.push([0.05, z], [0.55, z]);
    const sweep = await one({
      robot: car,
      world: { ...world, spawn: { position: [0.05, -0.15], heading: 0 } },
      rule,
      ms: 12000,
      plugins: [steerTo(lanes, 0.5)],
    });
    expect(sweep.passed, sweep.reason).toBe(true);
    const once = await one({ robot: car, world, rule, ms: 2000, inputs: both(0.6) });
    expect(once.passed).toBe(false);
    expect(once.reason).toMatch(/swept only \d+%/);
    const missing = await one({ robot: car, world: room(), rule, ms: 10 });
    expect(missing.reason).toContain("no goal zone");
  });

  it("stopAt: stopping on the target passes, stopping short or still moving fails", async () => {
    // Full duty for 0.9 s then brake: the car stops about 0.6 m ahead (as in reachZone).
    const rule = { type: "stopAt", position: [0.6, 0], maxError: 0.1 };
    const ms = 2500;
    const on = await one({
      robot: car,
      world: room(),
      rule,
      ms,
      inputs: [...both(1), ...both(0, 900)],
    });
    expect(on.passed, on.reason).toBe(true);
    expect(on.reason).toMatch(/stopped \d/);
    // Same run, target 30 cm to the side: the error counts both floor axes.
    const aside = await one({
      robot: car,
      world: room(),
      rule: { ...rule, position: [0.6, 0.3] },
      ms,
      inputs: [...both(1), ...both(0, 900)],
    });
    expect(aside.passed).toBe(false);
    const short = await one({
      robot: car,
      world: room(),
      rule,
      ms,
      inputs: [...both(1), ...both(0, 300)],
    });
    expect(short.passed).toBe(false);
    expect(short.reason).toContain("from the target (at most");
    const moving = await one({ robot: car, world: room(), rule, ms, inputs: both(0.5) });
    expect(moving.passed).toBe(false);
    expect(moving.reason).toContain("still moving");
  });

  it("followDistance: keeping pace with the walker passes, standing still fails", async () => {
    // The walker starts 48 cm ahead and walks at 0.2 m/s; the car at duty 0.3 does about 0.2 m/s.
    const world = followTrack();
    const rule = { type: "followDistance", object: "walker", min: 0.2, max: 0.8, minShare: 0.9 };
    const pace = await one({ robot: car, world, rule, ms: 5000, inputs: both(0.3) });
    expect(pace.passed, pace.reason).toBe(true);
    const still = await one({ robot: car, world, rule, ms: 5000 });
    expect(still.passed).toBe(false);
    expect(still.reason).toContain("fell as far back as");
    // Twice the walker's pace: the car catches it and rides on its heels, inside `max` but under `min`.
    const close = await one({ robot: car, world, rule, ms: 5000, inputs: both(0.6) });
    expect(close.passed).toBe(false);
    const near = Number(/came as close as ([\d.]+) cm/.exec(close.reason)![1]);
    expect(near).toBeLessThan(20);
    const none = await one({ robot: car, world: room(), rule, ms: 10 });
    expect(none.reason).toContain('no object "walker"');
  });

  it("platoon: a follower at the right gap passes, one too close or too far behind fails", async () => {
    // The leader at the spawn, the follower `gap` behind it; both drive at the same duty.
    const world = (gap: number) => room({ fleet: [{ position: [-gap, 0], heading: 0 }] });
    const rule = { type: "platoon", min: 0.3, max: 0.8, minDistance: 0.5, minShare: 0.9 };
    const run = (gap: number, follower = 0.6) =>
      one({
        robot: car,
        world: world(gap),
        rule,
        ms: 2500,
        inputs: both(0.6),
        guestPlugins: [[drive(follower)]],
      });
    const good = await run(0.5);
    expect(good.passed, good.reason).toBe(true);
    const tooClose = await run(0.22);
    expect(tooClose.passed).toBe(false);
    expect(tooClose.reason).toMatch(/robot 1 was 2\d\.\d cm behind the robot ahead/);
    const left = await run(0.5, 0);
    expect(left.passed).toBe(false);
    expect(left.reason).toContain("behind the robot ahead");
  });

  it("formation with altitude: both up passes; either robot on the floor fails", async () => {
    const world = room({ fleet: [{ position: [0, 1], heading: 0 }] });
    const rule = { type: "formation", offsets: [[0, 1]], tolerance: 0.1, altitude: 0.3 };
    const run = (lead: boolean, follow: boolean) =>
      one({
        robot: car,
        world,
        rule,
        ms: 2500,
        plugins: lead ? [holdAt(0.5)] : [],
        guestPlugins: [follow ? [holdAt(0.5)] : []],
      });
    const up = await run(true, true);
    expect(up.passed, up.reason).toBe(true);
    for (const [lead, follow] of [
      [false, false],
      [false, true],
      [true, false],
    ] as const) {
      const r = await run(lead, follow);
      expect(r.passed, `leader up ${lead}, follower up ${follow}`).toBe(false);
      expect(r.reason).toContain("at least 0.3 m up");
    }
  });

  it("robotsApart: the distance is 3D, so two robots stacked 70 cm apart are 70 cm apart", async () => {
    // Same floor point; the host held 0.3 m up, the guest (spawned 1 m up) held at 1 m.
    const world = room({ fleet: [{ position: [0, 0], heading: 0, elevation: 1 }] });
    const run = (min: number) =>
      one({
        robot: car,
        world,
        rule: { type: "robotsApart", min, fromMs: 1500 },
        ms: 2500,
        plugins: [holdAt(0.3)],
        guestPlugins: [[holdAt(1)]],
      });
    const apart = await run(0.5);
    expect(apart.passed, apart.reason).toBe(true);
    expect(apart.reason).toMatch(/never came closer than (6[5-9]|7[0-5])\.\d cm/);
    const close = await run(0.9);
    expect(close.passed).toBe(false);
    expect(close.reason).toMatch(/came within (6[5-9]|7[0-5])\.\d cm/);
  });

  it("visitZones: zones in order pass, out of order or missed fails", async () => {
    const world = room({
      goals: [
        { id: "a", center: [0.4, 0], radius: 0.1 },
        { id: "b", center: [0.9, 0], radius: 0.1 },
      ],
    });
    const run = (zones: string[], ordered = true) =>
      one({
        robot: car,
        world,
        rule: { type: "visitZones", zones, ordered },
        ms: 2500,
        inputs: both(1),
      });
    const inOrder = await run(["a", "b"]);
    expect(inOrder.passed, inOrder.reason).toBe(true);
    const reversed = await run(["b", "a"]);
    expect(reversed.passed).toBe(false);
    expect(reversed.reason).toContain('never "a" after that');
    expect((await run(["b", "a"], false)).passed).toBe(true);
    const missing = await run(["a", "nope"]);
    expect(missing.reason).toContain('no goal zone "nope"');
  });

  it("wheelsOnGround: the rocker-bogie keeps six down on rocks, a car on its side does not", async () => {
    const rule = { type: "wheelsOnGround", minWheels: 6, minShare: 0.9, fromMs: 500 };
    const inputs = ["l298n1:A", "l298n1:B"].map((id) => ({ step: 0, id, value: 0.6 }));
    const rover = await one({ robot: rockerBogie(), world: marsTerrain(), rule, ms: 3000, inputs });
    expect(rover.passed, rover.reason).toBe(true);
    // The 2WD car has only two wheels: asking for six always fails, and says how many touched.
    const two = await one({ robot: car, world: room(), rule, ms: 1000 });
    expect(two.passed).toBe(false);
    expect(two.reason).toContain("just 2 touched");
  });

  it("refuses rules that are not about the world", async () => {
    await expect(
      checkWorld({
        robot: car,
        world: room(),
        rules: [{ type: "serialContains", text: "x" }],
        ms: 1,
      }),
    ).rejects.toThrow("not a world rule");
  });

  it("drawingMatches with a tool: the plotter pen's square passes, a short side fails", async () => {
    // A 40 mm square from the pen's home, 5 steps per mm, drawn with the pen down.
    const [hx, hz] = PLOTTER.home;
    const side = 0.04;
    const target: [number, number][] = [
      [hx, hz],
      [hx + side, hz],
      [hx + side, hz + side],
      [hx, hz + side],
    ];
    const pulse = (deg: number) => 544 + (deg / 180) * 1856;
    const square = (short = 1, liftSecond = false): InputEvent[] => {
      const ev: InputEvent[] = [{ step: 0, id: "servo1", value: pulse(PLOTTER.down) }];
      let t = 300;
      const n = side * 5000;
      const leg = (id: string, from: number, to: number) => {
        for (let i = 1; i <= Math.abs(to - from); i++)
          ev.push({ step: (t += 2), id, value: from + Math.sign(to - from) * i });
      };
      // Lift or lower the pen, then wait for the servo to settle.
      const pen = (deg: number) => {
        ev.push({ step: (t += 300), id: "servo1", value: pulse(deg) });
        t += 300;
      };
      leg("drvX", 0, n);
      if (liftSecond) pen(PLOTTER.up);
      leg("drvY", 0, n * short);
      if (liftSecond) pen(PLOTTER.down);
      leg("drvX", n, 0);
      leg("drvY", n * short, 0);
      return ev;
    };
    const rule = {
      type: "drawingMatches",
      target,
      closed: true,
      tolerance: 0.002,
      tool: "pen",
    };
    const world = room({
      sheets: [
        { id: "paper", center: [0, 0], size: [0.297, 0.21], top: PLOTTER.bed, thickness: 0.002 },
      ],
    });
    const good = await one({ robot: xyPlotter(), world, rule, ms: 2200, inputs: square() });
    expect(good.passed, good.reason).toBe(true);
    const bad = await one({ robot: xyPlotter(), world, rule, ms: 2200, inputs: square(0.5) });
    expect(bad.passed).toBe(false);
    expect(bad.reason).toMatch(/on the target shape|covers only/);
    // The pen lifted over the second side: the gap between strokes is not ink.
    const gap = await one({ robot: xyPlotter(), world, rule, ms: 3500, inputs: square(1, true) });
    expect(gap.passed).toBe(false);
    expect(gap.reason).toMatch(/covers only/);
    const none = await one({ robot: xyPlotter(), world, rule: { ...rule, tool: "laser" }, ms: 10 });
    expect(none.reason).toContain('no tool "laser"');
  });
});
