import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  SimulationHost,
  type FromWorker,
  type ModelSpec,
  type PhysicsFactory,
} from "@iotsprout/sim-core";
import { BLDC_2306_2300KV, bldcPlugin, bldcStep, bldcTargetRpm } from "../forces/bldc";
import { servoPlugin, stepperPlugin } from "../forces/joints";
import { MG996R, SG90 } from "../forces/servo";
import { BYJ48, NEMA17, type StepperParams } from "../forces/stepper";
import { physicsFactory, type BridgeFactory } from "../physicsFactory";
import { RAPIER } from "../rapier";
import { TT_MOTOR, type AnyRobotSpecInput as RobotSpecInput } from "@iotsprout/robot";
import type { PhysicsSession } from "../session";
import type { World, WorldPlugin } from "../world";
import { actuatorBridge, actuatorInput } from "./bridge";

const hex = (name: string) =>
  readFileSync(new URL(`../../../sim-core/test/fixtures/${name}.hex`, import.meta.url), "utf8");
const POWER = { GND: "low" } as const;

/** TT motor no-load speed at its rated 6 V, rad/s. */
const W0 = TT_MOTOR.noLoadSpeed;

/** A 2WD car whose wheel motors listen to the given world inputs. */
function car(left: string, right: string): RobotSpecInput {
  const wheel = (id: string, z: number, actuator: string) => ({
    id,
    position: [0.04, -0.01, z] as [number, number, number],
    radius: 0.0325,
    width: 0.026,
    mass: 0.03,
    motor: { actuator, params: TT_MOTOR },
  });
  return {
    version: 1,
    chassis: { size: [0.2, 0.03, 0.12], mass: 0.4 },
    wheels: [wheel("left", -0.075, left), wheel("right", 0.075, right)],
    casters: [{ id: "caster", position: [-0.07, -0.0325, 0], radius: 0.01 }],
  };
}
/** A heavy base for arms and rotors. */
const BASE: RobotSpecInput = { version: 1, chassis: { size: [0.2, 0.1, 0.2], mass: 5 } };

/**
 * Runs a compiled sketch with its circuit's device models in SimulationHost, with the robot
 * worker's physics: the actuator bridge plus `extra` plugins, 1 ms lockstep.
 */
async function simulate(
  sketch: string,
  models: ModelSpec[],
  robot: RobotSpecInput,
  extra: BridgeFactory[] = [],
  invert: string[] = [],
  world: Record<string, unknown> = { version: 1 },
) {
  let t = 0;
  const queue: (() => void)[] = [];
  const serial: string[] = [];
  let session: PhysicsSession | undefined;
  // Called after every 1 ms step.
  let probe: ((w: World) => void) | undefined;
  const probing: BridgeFactory = () => [{ name: "probe", afterStep: (w) => probe?.(w) }];
  const base = physicsFactory([actuatorBridge({ invert }), ...extra, probing]);
  const factory: PhysicsFactory = {
    init: base.init,
    create: (load, engine) => (session = base.create(load, engine) as PhysicsSession),
  };
  const host = new SimulationHost(
    (m: FromWorker) => {
      if (m.type === "serial") serial.push(m.text);
      if (m.type === "error") throw new Error(m.message);
    },
    { now: () => t, schedule: (fn) => queue.push(fn), budgetMs: 1e9 },
    factory,
  );
  host.handle({ type: "load", hex: hex(sketch), models });
  host.handle({ type: "robot", robot, world });
  await host.robotReady;
  return {
    get world(): World {
      return session!.world;
    },
    get serial() {
      return serial.join("");
    },
    /** Calls `fn` after every 1 ms step from now on (replacing the previous one). */
    probe(fn: ((w: World) => void) | undefined) {
      probe = fn;
    },
    /** Runs until `done` holds after a step; returns that step. */
    untilStep(done: (w: World) => boolean): number {
      let hit = -1;
      probe = (w) => void (hit < 0 && done(w) && (hit = w.steps));
      while (hit < 0 && session!.world.steps < 10_000) {
        t += 1;
        queue.shift()?.();
      }
      probe = undefined;
      return hit;
    },
    /** Runs until the sketch has printed `text` (at most 10 simulated seconds). */
    untilSerial(text: string) {
      while (!serial.join("").includes(text) && session!.world.steps < 10_000) {
        t += 1;
        queue.shift()?.();
      }
    },
    /** Runs to simulated time `ms`. */
    until(ms: number) {
      while (session!.world.steps < ms) {
        t += 1;
        queue.shift()?.();
      }
    },
  };
}

/** Puts the car on a stand 10 cm up: its wheels spin free, so their speed shows the drive alone. */
const stand: BridgeFactory = () => [
  {
    name: "stand",
    setup(w) {
      const p = w.chassis.translation();
      w.chassis.setTranslation({ x: p.x, y: p.y + 0.1, z: p.z }, true);
      for (const wheel of w.wheels) {
        const q = wheel.body.translation();
        wheel.body.setTranslation({ x: q.x, y: q.y + 0.1, z: q.z }, true);
      }
      w.chassis.setBodyType(RAPIER.RigidBodyType.Fixed, true);
    },
  },
];

const wheelSpeed = (w: World, id: string) => w.wheelSpeed(w.wheels.find((x) => x.id === id)!);

/** Mean wheel speed over `ms` from now, rad/s (smooths the 490 Hz PWM ripple). */
function meanSpeed(s: Awaited<ReturnType<typeof simulate>>, id: string, ms: number) {
  let sum = 0;
  let n = 0;
  const end = s.world.steps + ms;
  s.probe((w) => {
    if (w.steps > end) return;
    sum += wheelSpeed(w, id);
    n++;
  });
  s.until(end);
  s.probe(undefined);
  return sum / n;
}

/** A light arm or disc on a revolute joint about y above the base, built in setup. */
function onShaft(
  build: (mount: Parameters<typeof servoPlugin>[2]) => { plugin: WorldPlugin },
): BridgeFactory {
  return () => {
    let inner: WorldPlugin | undefined;
    return [
      {
        name: "shaft",
        setup(w) {
          const arm = w.physics.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.3, 0).setCanSleep(false),
          );
          w.physics.createCollider(
            RAPIER.ColliderDesc.cuboid(0.03, 0.004, 0.004).setMass(0.01),
            arm,
          );
          inner = build({
            parent: w.chassis,
            child: arm,
            anchorParent: { x: 0, y: 0.1, z: 0 },
            anchorChild: { x: 0, y: -0.02, z: 0 },
            axis: { x: 0, y: 1, z: 0 },
          }).plugin;
          inner.setup?.(w);
        },
        beforeStep: (w) => inner!.beforeStep?.(w),
        afterStep: (w) => inner!.afterStep?.(w),
      },
    ];
  };
}

describe("actuator bridge: compiled sketch to the 3D world", () => {
  it("L298N: PWM on ENA sets wheel A's speed, IN3/IN4 reverse wheel B", async () => {
    const s = await simulate(
      "l298n",
      [
        {
          part: "drv",
          model: "l298n",
          pins: { ENA: "D9", IN1: "D8", IN2: "D7", IN3: "D5", IN4: "D4", "12V": "high", ...POWER },
          props: { enaJumper: false, enbJumper: true },
        },
      ],
      car("drv:A", "drv:B"),
      [],
      ["drv:B"], // motor B is mounted mirrored: its "backward" drives the car forward
    );
    s.until(300);
    expect(meanSpeed(s, "left", 100)).toBeCloseTo(W0, 0);
    expect(meanSpeed(s, "right", 100)).toBeCloseTo(W0, 0);
    s.until(850);
    // PWM 128 of 255: half speed.
    expect(meanSpeed(s, "left", 100) / W0).toBeCloseTo(128 / 255, 1);
    // Driving straight at full speed, the car covered about v·t.
    expect(s.world.chassis.translation().x).toBeGreaterThan(0.3);
    // "reverse": A turns backward while B still drives forward, so the car spins on the spot
    // and the tyres scrub; the wheel turns backward near its no-load speed.
    s.until(1400);
    expect(s.world.input("drv:A")).toBe(-1);
    expect(meanSpeed(s, "left", 90) / -W0).toBeGreaterThan(0.85);
    s.until(1800);
    // "brake": A's winding is shorted; B still pushes, so A only rolls along with the car.
    expect(s.world.input("drv:A")).toBe(0);
    expect(Math.abs(meanSpeed(s, "left", 100))).toBeLessThan(0.25 * W0);
    expect(s.serial).toBe("full\r\nhalf\r\nreverse\r\nbrake\r\n");
    expect(s.world.input(actuatorInput("drv", "B"))).toBe(1);
  });

  it("L293D through a DC motor part: the motor's own terminals feed the wheel", async () => {
    const s = await simulate(
      "l293d",
      [
        {
          part: "m1",
          model: "dc-motor",
          pins: { "+": "hb:OUT1", "-": "hb:OUT2" },
          props: {},
        },
        {
          part: "hb",
          model: "l293d",
          pins: { EN1: "D9", IN1: "D8", IN2: "D7", VCC1: "high", VCC2: "high", ...POWER },
          props: {},
        },
      ],
      car("m1", "hb:A"),
    );
    s.until(300);
    expect(meanSpeed(s, "left", 100)).toBeCloseTo(W0, 0);
    expect(meanSpeed(s, "right", 100)).toBeCloseTo(W0, 0);
    s.until(850);
    expect(meanSpeed(s, "left", 100) / W0).toBeCloseTo(0.5, 1);
    s.until(1300);
    expect(meanSpeed(s, "right", 100)).toBeCloseTo(-W0, 0);
  });

  it("TB6612FNG: A full forward, B half backward, then short brake and standby", async () => {
    const s = await simulate(
      "tb6612",
      [
        {
          part: "tb",
          model: "tb6612",
          pins: {
            PWMA: "D5",
            AIN1: "D7",
            AIN2: "D8",
            PWMB: "D6",
            BIN1: "D4",
            BIN2: "D2",
            STBY: "D9",
            VM: "high",
            VCC: "high",
            ...POWER,
          },
          props: {},
        },
      ],
      car("tb:A", "tb:B"),
      [stand],
    );
    s.until(200);
    expect(meanSpeed(s, "left", 100) / W0).toBeCloseTo(1, 1);
    expect(meanSpeed(s, "right", 100) / W0).toBeCloseTo(-128 / 255, 1);
    s.until(800);
    expect(Math.abs(meanSpeed(s, "left", 100))).toBeLessThan(0.5);
    expect(s.world.input("tb:A")).toBe(0);
  });

  it("servo on a board pin: Servo.h write(90) turns an SG90 arm to 90° at its rated speed", async () => {
    let state: { angle: number; setPoint: number } | undefined;
    const s = await simulate(
      "servo_steps",
      [{ part: "sv", model: "servo", pins: { PWM: "D9", "V+": "high", ...POWER }, props: {} }],
      BASE,
      [
        onShaft((mount) => {
          const p = servoPlugin("sv", SG90, mount, 0);
          state = p.state;
          return p;
        }),
      ],
    );
    s.until(900);
    expect(state!.angle).toBeCloseTo(0, 0);
    // write(90) at about 1000 ms; 0.1 s/60° gives 60° 100 ms later.
    s.untilSerial("90\r\n");
    const start = s.untilStep((w) => w.input("sv") > 1400);
    s.until(start + 100);
    expect(state!.angle).toBeGreaterThan(50);
    expect(state!.angle).toBeLessThan(65);
    s.until(1900);
    expect(state!.angle).toBeCloseTo(90, -0.5);
    s.until(2600);
    expect(state!.angle).toBeCloseTo(180, -0.5);
  });

  it("servo on a PCA9685 output: an MG996R follows the I2C-set pulse", async () => {
    let state: { angle: number } | undefined;
    const s = await simulate(
      "pca9685",
      [
        {
          part: "sv",
          model: "servo",
          pins: { PWM: "pca:PWM0", "V+": "high", ...POWER },
          props: {},
        },
        {
          part: "pca",
          model: "pca9685",
          pins: { SDA: "A4", SCL: "A5", VCC: "high", ...POWER },
          props: {},
        },
      ],
      BASE,
      [
        onShaft((mount) => {
          const p = servoPlugin("sv", MG996R, mount, 0);
          state = p.state;
          return p;
        }),
      ],
    );
    s.until(450);
    // 995 µs on Servo.h's 544–2400 µs range: 43.8°.
    expect(state!.angle).toBeCloseTo(((995.4 - 544) / 1856) * 180, -0.5);
    expect(s.world.input("pca:15")).toBeCloseTo(1e6 / 50.03, -1); // full on: the whole period
    s.until(1200);
    expect(state!.angle).toBeCloseTo(((1498.2 - 544) / 1856) * 180, -0.5);
  });

  const stepper = (
    sketch: string,
    part: string,
    model: string,
    pins: Record<string, string>,
    params: StepperParams,
  ) => {
    let state: { angle: number; slip: number } | undefined;
    return {
      run: () =>
        simulate(sketch, [{ part, model, pins, props: {} }], BASE, [
          onShaft((mount) => {
            const p = stepperPlugin(part, params, mount);
            state = p.state;
            return p;
          }),
        ]),
      state: () => state!,
    };
  };

  it("A4988: STEP pulses turn a NEMA 17 joint, and the disabled outputs leave it", async () => {
    const st = stepper(
      "a4988",
      "drv",
      "a4988",
      {
        STEP: "D3",
        DIR: "D4",
        EN: "D5",
        MS1: "low",
        MS2: "low",
        MS3: "low",
        RST: "high",
        SLP: "high",
        VMOT: "high",
        VDD: "high",
        ...POWER,
      },
      NEMA17,
    );
    const s = await st.run();
    s.until(260);
    expect(s.serial).toBe("forward\r\n");
    expect((st.state().angle * 180) / Math.PI).toBeCloseTo(360, -0.5); // 200 × 1.8°
    s.until(600);
    expect((st.state().angle * 180) / Math.PI).toBeCloseTo(270, -0.5);
    expect(st.state().slip).toBe(0);
  });

  it("28BYJ-48 + ULN2003: the Stepper library's 2048 steps are one output turn", async () => {
    const st = stepper(
      "uln2003",
      "step",
      "uln2003-stepper",
      { IN1: "D8", IN2: "D9", IN3: "D10", IN4: "D11", VCC: "high", ...POWER },
      BYJ48,
    );
    const s = await st.run();
    // The half-step turn back starts right after "full": the furthest it got is one turn.
    let peak = 0;
    let peakAngle = 0;
    s.probe((w) => {
      if (w.input("step") <= peak) return;
      peak = w.input("step");
      peakAngle = (st.state().angle * 180) / Math.PI;
    });
    s.untilSerial("half\r\n");
    // Sampled each ms at about 2 steps per ms (setSpeed(60)): within a step or two of 2048.
    expect(peak).toBeGreaterThanOrEqual(2046);
    // The joint lags the field by under a step (0.18°) while it turns.
    expect(peakAngle).toBeCloseTo((peak * 360) / 2048, 0);
    expect(st.state().slip).toBe(0);
    s.until(s.world.steps + 20);
    expect(s.world.input("step")).toBe(0);
    expect((st.state().angle * 180) / Math.PI).toBeCloseTo(0, 0);
  });

  it("ESC: arms on low throttle, then the rotor spins up with the motor's time constant", async () => {
    let rotor: { rpm: number } | undefined;
    const s = await simulate(
      "esc",
      [{ part: "esc1", model: "esc", pins: { SIG: "D9", VBAT: "high", ...POWER }, props: {} }],
      BASE,
      [
        () => {
          const p = bldcPlugin("esc1", BLDC_2306_2300KV, 11.1);
          rotor = p.state;
          return [p.plugin];
        },
      ],
    );
    s.until(1900);
    // Disarmed, then armed at minimum: Servo.h's few µs of jitter is a few rpm at most.
    expect(rotor!.rpm).toBeLessThan(50);
    const half = bldcTargetRpm(BLDC_2306_2300KV, 0.5, 11.1);
    s.until(2900);
    expect(rotor!.rpm / half).toBeCloseTo(1, 1);
    // One time constant after full throttle: 63 % of the way from half to full.
    const step = s.untilStep((w) => w.input("esc1") > 0.99) - 1;
    s.until(step + 30);
    const full = bldcTargetRpm(BLDC_2306_2300KV, 1, 11.1);
    expect((rotor!.rpm - half) / (full - half)).toBeCloseTo(1 - Math.exp(-1), 1);
    s.until(step + 300);
    expect(rotor!.rpm / full).toBeCloseTo(1, 2);
  });
});

describe("BLDC motor model", () => {
  it("reaches Kv·V·load at full throttle with a first-order lag", () => {
    const p = { kv: 1000, tau: 0.05, loadFactor: 0.8 };
    expect(bldcTargetRpm(p, 1, 10)).toBe(8000);
    expect(bldcTargetRpm(p, 2, 10)).toBe(8000); // clamped
    expect(bldcTargetRpm(p, -1, 10)).toBe(0);
    let rpm = 0;
    for (let i = 0; i < 50; i++) rpm = bldcStep(p, rpm, 8000, 0.001);
    expect(rpm / 8000).toBeCloseTo(1 - Math.exp(-1), 6);
    // Exact at any step: one 50 ms step lands at the same place.
    expect(bldcStep(p, 0, 8000, 0.05) / 8000).toBeCloseTo(1 - Math.exp(-1), 9);
  });
});
