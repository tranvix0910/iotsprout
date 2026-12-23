import {
  gpsBoat,
  robotDisplacement,
  robotFish,
  robotMass,
  rov,
  rudderBoat,
  sailboat,
  twinBoat,
} from "@iotsprout/robot";
import { beforeAll, describe, expect, it } from "vitest";
import { initPhysics } from "./rapier";
import { headingOf } from "./math";
import { diveTank, fishTank, lake, pool, sailingLake } from "./sandboxes";
import { attitude } from "./telemetry";
import { World, jointAngle } from "./world";
import type { WorldSpecInput } from "./worldSpec";

beforeAll(initPhysics);

const depth = (w: World) => w.spec.water!.level - w.chassis.translation().y;
const servoUs = (deg: number) => 544 + (Math.max(0, Math.min(180, deg)) / 180) * 1856;

/** Runs `ms` steps, calling `each` before every step. */
function run(w: World, ms: number, each?: (w: World, step: number) => void) {
  for (let s = 0; s < ms; s++) {
    each?.(w, s);
    w.step();
  }
}

describe("floating (T15.23)", () => {
  it.each([
    ["S1 twin boat", twinBoat, pool],
    ["S2 rudder boat", rudderBoat, pool],
    ["S3 GPS boat", gpsBoat, lake],
    ["S4 sailboat", sailboat, sailingLake],
    ["S6 robot fish", robotFish, fishTank],
  ] as const)("%s floats level at its waterline", (_, robot, world) => {
    const w = new World(robot(), world());
    run(w, 4000);
    // The chassis origin sits within a few cm of the surface and the hull is upright.
    expect(Math.abs(depth(w))).toBeLessThan(0.04);
    const a = attitude(w.chassis.rotation());
    expect(Math.abs(a.roll)).toBeLessThan(6);
    expect(Math.abs(a.pitch)).toBeLessThan(6);
    // And it has nearly stopped bobbing (no added mass and little heave damping: see buoyancy.ts).
    expect(Math.abs(w.chassis.linvel().y)).toBeLessThan(0.05);
    w.free();
  });

  it("the waterline matches Archimedes: weight = ρ·g·submerged volume", () => {
    // A 1 kg box 20 × 10 × 20 cm sinks until 1 kg of water is pushed away: 1 / (997 × 0.04) m.
    const box = {
      version: 2 as const,
      bodies: [
        {
          id: "box",
          custom: [
            { shape: "box" as const, size: [0.2, 0.1, 0.2] as [number, number, number], mass: 1 },
          ],
        },
      ],
    };
    const w = new World(box, pool());
    run(w, 5000);
    const draft = w.spec.water!.level - (w.chassis.translation().y - 0.05);
    expect(draft).toBeCloseTo(1 / (997 * 0.04), 3);
    w.free();
    // The catamaran: 0.73 kg on 4.4 L of pontoons floats with a sixth of them under water.
    const mass = robotMass(twinBoat()).mass;
    expect(mass / 997 / robotDisplacement(twinBoat())).toBeLessThan(0.2);
  });

  it("a hull rights itself after a 30° heel", () => {
    const w = new World(rudderBoat(), pool());
    run(w, 1000);
    const q = w.chassis.rotation();
    const h = Math.sin((15 * Math.PI) / 180);
    w.chassis.setRotation({ x: h * 1, y: 0, z: 0, w: Math.cos((15 * Math.PI) / 180) * 1 }, true);
    expect(Math.abs(attitude(w.chassis.rotation()).roll)).toBeGreaterThan(25);
    run(w, 4000);
    expect(Math.abs(attitude(w.chassis.rotation()).roll)).toBeLessThan(5);
    expect(q).toBeDefined();
    w.free();
  });

  it("lead sinks, and nothing floats where there is no water", () => {
    const lead = {
      version: 2 as const,
      bodies: [
        {
          id: "lead",
          custom: [
            {
              shape: "box" as const,
              size: [0.05, 0.02, 0.05] as [number, number, number],
              mass: 0.57,
            },
          ],
        },
      ],
    };
    const w = new World(lead, {
      ...pool(),
      spawn: { position: [0, 0], heading: 0, elevation: 0.45 },
    });
    run(w, 3000);
    expect(depth(w)).toBeGreaterThan(0.45);
    w.free();
    const dry = {
      ...pool(),
      water: {
        ...pool().water!,
        area: [
          [2.5, 1.5],
          [2.9, 1.9],
        ],
      },
    } as WorldSpecInput;
    const b = new World(twinBoat(), dry);
    run(b, 3000);
    expect(b.chassis.translation().y).toBeLessThan(0.1);
    b.free();
  });
});

describe("propulsion (T15.23)", () => {
  it("S1: equal thrust goes straight, different thrust turns toward the slower side", () => {
    const w = new World(twinBoat(), pool());
    run(w, 1500, (w) => {
      w.setInput("l298n1:A", 1);
      w.setInput("l298n1:B", 1);
    });
    const v = w.chassis.linvel();
    // Two 5.9 N thrusters against ~0.2 drag on 2×(70×70 mm): about 1.8 m/s.
    expect(v.x).toBeGreaterThan(1.4);
    expect(v.x).toBeLessThan(2.2);
    expect(Math.abs(headingOf(w.chassis.rotation()))).toBeLessThan(2);
    w.free();
    const t = new World(twinBoat(), pool());
    run(t, 1500, (w) => {
      w.setInput("l298n1:A", 1);
      w.setInput("l298n1:B", 0.3);
    });
    // Left faster: the boat turns right (heading falls, clockwise seen from above).
    expect(headingOf(t.chassis.rotation())).toBeLessThan(-30);
    t.free();
  });

  it("S2: the rudder only steers while water flows past it", () => {
    const still = new World(rudderBoat(), pool());
    run(still, 2000, (w) => w.setInput("rudder", servoUs(120)));
    // Only the servo's own reaction turns the hull a few degrees as the blade swings over.
    expect(Math.abs(headingOf(still.chassis.rotation()))).toBeLessThan(10);
    still.free();
    const moving = new World(rudderBoat(), pool());
    run(moving, 2000, (w) => {
      w.setInput("l298n1:B", 1);
      w.setInput("rudder", servoUs(120));
    });
    // More than 90° turns the boat right.
    expect(headingOf(moving.chassis.rotation())).toBeLessThan(-30);
    moving.free();
  });

  it("S3: the lake's current carries a drifting boat south at its speed", () => {
    const w = new World(gpsBoat(), lake());
    run(w, 6000);
    const v = w.chassis.linvel();
    expect(v.z).toBeGreaterThan(0.1);
    expect(v.z).toBeLessThan(0.16);
    w.free();
  });

  it("S4: the sail drives the boat on a reach and heels it, and it makes progress upwind close-hauled", () => {
    const reach = new World(sailboat(), {
      ...sailingLake(),
      spawn: { position: [0, 6], heading: 0, elevation: 0.92 },
    });
    run(reach, 6000, (w) => w.setInput("winch", servoUs(90)));
    const v = reach.chassis.linvel();
    expect(Math.hypot(v.x, v.z)).toBeGreaterThan(0.5);
    // Wind from the left (north) heels it to the right.
    expect(attitude(reach.chassis.rotation()).roll).toBeGreaterThan(3);
    // The boom (aft of the mast) swings out to leeward, the right side: positive about +y.
    const rig = reach.bodies.get("rig")!;
    expect(jointAngle(reach.chassis, rig, { x: 0, y: 1, z: 0 })).toBeGreaterThan(0.3);
    reach.free();
    // Close-hauled at 45° off the wind (heading 135: north-west) it gains ground to windward.
    const beat = new World(sailboat(), sailingLake());
    run(beat, 8000, (w) => w.setInput("winch", servoUs(27)));
    expect(beat.chassis.translation().z).toBeLessThan(5.5);
    beat.free();
    // Head to wind it cannot sail: it is pushed backward.
    const irons = new World(sailboat(), {
      ...sailingLake(),
      spawn: { position: [0, 6], heading: 90, elevation: 0.92 },
    });
    run(irons, 6000, (w) => w.setInput("winch", servoUs(27)));
    expect(irons.chassis.translation().z).toBeGreaterThan(6.05);
    irons.free();
  });

  it("S4: the sheet limits how far the boom swings out", () => {
    const w = new World(sailboat(), {
      ...sailingLake(),
      spawn: { position: [0, 6], heading: 180, elevation: 0.92 },
    });
    const rig = w.bodies.get("rig")!;
    run(w, 3000, (w) => w.setInput("winch", servoUs(36)));
    // A fifth of the winch's travel lets the boom out a fifth of 85°.
    const a = Math.abs(jointAngle(w.chassis, rig, { x: 0, y: 1, z: 0 })) * (180 / Math.PI);
    expect(a).toBeGreaterThan(14);
    expect(a).toBeLessThan(20);
    w.free();
  });

  it("S6: a flapping tail swims the fish forward; a still tail does not", () => {
    const flap = new World(robotFish(), fishTank());
    run(flap, 5000, (w, s) =>
      w.setInput("tail", servoUs(90 + 30 * Math.sin((2 * Math.PI * 2 * s) / 1000))),
    );
    expect(flap.chassis.translation().x).toBeGreaterThan(-1.2);
    flap.free();
    const still = new World(robotFish(), fishTank());
    run(still, 5000, (w) => w.setInput("tail", servoUs(90)));
    expect(still.chassis.translation().x).toBeLessThan(-1.37);
    still.free();
  });
});

describe("underwater (T15.24)", () => {
  it("S5: the ROV is trimmed a little positive: it floats just awash", () => {
    const spec = rov();
    const ratio = robotMass(spec).mass / (997 * robotDisplacement(spec));
    expect(ratio).toBeGreaterThan(0.93);
    expect(ratio).toBeLessThan(0.99);
    const w = new World(spec, diveTank());
    run(w, 4000);
    expect(depth(w)).toBeGreaterThan(0);
    expect(depth(w)).toBeLessThan(0.1);
    expect(Math.abs(attitude(w.chassis.rotation()).pitch)).toBeLessThan(5);
    w.free();
  });

  it("S5: the vertical thrusters push it down; it rises again when they stop", () => {
    const w = new World(rov(), diveTank());
    run(w, 5000, (w) => {
      w.setInput("escVL", 0.3);
      w.setInput("escVR", 0.3);
    });
    const deep = depth(w);
    expect(deep).toBeGreaterThan(0.6);
    run(w, 5000, (w) => {
      w.setInput("escVL", 0);
      w.setInput("escVR", 0);
    });
    expect(depth(w)).toBeLessThan(deep - 0.2);
    w.free();
  });

  it("S5: the forward thrusters drive it ahead level", () => {
    const w = new World(rov(), diveTank());
    run(w, 3000, (w) => {
      w.setInput("escL", 0.3);
      w.setInput("escR", 0.3);
    });
    expect(w.chassis.linvel().x).toBeGreaterThan(0.3);
    expect(Math.abs(attitude(w.chassis.rotation()).pitch)).toBeLessThan(5);
    w.free();
  });

  it("replays a boat run to the same trajectory", () => {
    const a = new World(rudderBoat(), pool());
    run(a, 1500, (w, s) => {
      w.setInput("l298n1:B", 1);
      w.setInput("rudder", servoUs(s < 700 ? 90 : 120));
    });
    const b = new World(rudderBoat(), pool());
    let i = 0;
    for (let s = 0; s < 1500; s++) {
      while (i < a.recording.length && a.recording[i]!.step === s) {
        b.setInput(a.recording[i]!.id, a.recording[i]!.value);
        i++;
      }
      b.step();
    }
    expect(b.trajectoryHash).toBe(a.trajectoryHash);
    a.free();
    b.free();
  });
});
