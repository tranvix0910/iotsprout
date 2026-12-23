/**
 * The drone starter projects fly end to end (T15.21): the compiled sketch reads the MPU6050,
 * VL53L0X and GPS models the sensor bridge feeds, writes the ESCs with Servo.h, and the rotor
 * model flies the airframe. Graded with the world rules, as a lesson would be. Needs
 * COMPILER_URL (docs/SETUP.md) with the VL53L0X library.
 */
import { Checkpoints, type Project } from "@iotsprout/circuit";
import { grade } from "@iotsprout/grader";
import { prepareWorld, worldSandbox } from "@iotsprout/grader/world";
import { describe, expect, it } from "vitest";
import { DRONE_EXAMPLES } from "./droneSamples";

const URL_ = process.env.COMPILER_URL;

async function compile(code: string) {
  const res = await fetch(new URL("/compile", URL_), {
    method: "POST",
    headers: { "content-type": "application/json", connection: "close" },
    body: JSON.stringify({ code, board: "arduino:avr:nano" }),
  });
  const body = (await res.json()) as { ok: boolean; hex?: string; log: string };
  expect(body.ok, body.log).toBe(true);
  return body.hex!;
}

/** Grades a starter (or its code with one replacement) against world rules. */
async function check(id: string, runMs: number, rules: unknown[], change?: [string, string]) {
  await prepareWorld();
  const { project } = DRONE_EXAMPLES.find((e) => e.id === id)!;
  const code = change ? project.code.replace(change[0], change[1]) : project.code;
  if (change) expect(code).not.toBe(project.code);
  const hex = await compile(code);
  const cp = Checkpoints.parse({ runMs, rules });
  const r = grade({ ...project, code } as Project, hex, cp, { sandbox: worldSandbox });
  return Object.fromEntries(r.results.map((x) => [x.rule.type + (x.rule.label ?? ""), x]));
}

const passed = (r: Record<string, { passed: boolean; reason: string }>) =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.passed]));

describe.skipIf(!URL_)("drone starter projects", { timeout: 600_000 }, () => {
  it("D1: the test rig levels the bar; with the motors swapped it slams to a stop", async () => {
    const rules = [{ type: "maxTilt", maxDeg: 5, fromMs: 4000 }];
    expect(passed(await check("drone-gimbal-rig", 8000, rules))).toEqual({ maxTilt: true });
    const wrong = await check("drone-gimbal-rig", 8000, rules, [
      "escWrite(0, BASE + u);  // left",
      "escWrite(0, BASE - u);  // left (wrong sign)",
    ]);
    expect(wrong.maxTilt!.passed).toBe(false);
  });

  it("D3: the quad holds 1 m ± 10 cm for 10 s and lands; a wrong PID crashes", async () => {
    // The plate is at 1 m when the ToF height is 1 m; the hold starts once it has climbed.
    const rules = [
      { type: "holdAltitude", altitude: 1, tolerance: 0.1, fromMs: 6000, toMs: 16000 },
      { type: "maxTilt", maxDeg: 15 },
      { type: "holdAltitude", altitude: 0.115, tolerance: 0.03, fromMs: 21000, label: "landed" },
    ];
    const good = await check("drone-quad-hover", 23000, rules);
    expect(Object.values(good).map((x) => [x.passed, x.reason])).toEqual(
      Object.values(good).map((x) => [true, x.reason]),
    );
    // Rate damping of the wrong sign: every wobble grows until it flips.
    const wrong = await check("drone-quad-hover", 23000, rules, [
      "Pid rollRateP = {0.0012, 0, 0, 0, 0};",
      "Pid rollRateP = {-0.0012, 0, 0, 0, 0};",
    ]);
    expect(wrong.maxTilt!.passed).toBe(false);
    expect(wrong.holdAltitude!.passed).toBe(false);
  });

  it("D3/D4: the quad passes three gates in order and lands on the pad", async () => {
    const r = await check("drone-quad-gates", 40000, [
      { type: "passGates", gates: ["g1", "g2", "g3"] },
      { type: "reachZone", zone: "pad", stay: true },
      { type: "noCollision" },
    ]);
    expect(passed(r)).toEqual({ passGates: true, reachZone: true, noCollision: true });
  });

  it("D12: the delivery drone drops the parcel in the target zone", async () => {
    const rules = [
      { type: "objectInZone", object: "parcel", zone: "target", atEnd: true },
      { type: "maxTilt", maxDeg: 20 },
    ];
    expect(passed(await check("drone-delivery", 30000, rules))).toEqual({
      objectInZone: true,
      maxTilt: true,
    });
    // Dropping at once, while still over the start, misses.
    const early = await check("drone-delivery", 30000, rules, [
      "  hook.write(0);\n",
      "  hook.write(180);\n",
    ]);
    expect(early.objectInZone!.passed).toBe(false);
  });

  it("D6: the hexa loses motor 1 at 8 s and lands on four; without the re-mix it falls", async () => {
    const rules = [
      { type: "holdAltitude", altitude: 1.015, tolerance: 0.1, fromMs: 5000, toMs: 7900 },
      { type: "maxTilt", maxDeg: 20 },
      { type: "holdAltitude", altitude: 0.115, tolerance: 0.03, fromMs: 13000, label: "down" },
    ];
    const good = await check("drone-hexa-failure", 16000, rules);
    expect(Object.values(good).every((x) => x.passed)).toBe(true);
    const blind = await check("drone-hexa-failure", 16000, rules, [
      "  if (dead < 0 && (abs(roll) > 6 || abs(pitch) > 6)) {",
      "  if (false) {",
    ]);
    expect(blind.maxTilt!.passed).toBe(false);
  });

  /** Every rule's verdict by label, with the reason, for readable failures. */
  const verdicts = (r: Record<string, { passed: boolean; reason: string }>) =>
    Object.fromEntries(Object.entries(r).map(([k, v]) => [k, `${v.passed}: ${v.reason}`]));
  const allPass = (r: Record<string, { passed: boolean; reason: string }>) =>
    expect(verdicts(r)).toEqual(
      Object.fromEntries(Object.entries(r).map(([k, v]) => [k, `true: ${v.reason}`])),
    );

  it("D2: the blimp holds 1.5 m and flies a lap of the hall; steering reversed misses", async () => {
    const rules = [
      {
        type: "holdAltitude",
        altitude: 1.5,
        tolerance: 0.25,
        fromMs: 14000,
        toMs: 46000,
        label: "A",
      },
      { type: "visitZones", zones: ["c1", "c2", "c3", "start"], label: "L" },
      { type: "maxTilt", maxDeg: 20, label: "T" },
    ];
    allPass(await check("drone-blimp", 60000, rules));
    const wrong = await check("drone-blimp", 60000, rules, [
      "const float STEER = 1;",
      "const float STEER = -1;",
    ]);
    expect(wrong["visitZonesL"]!.passed).toBe(false);
  });

  /** The tricopter and coax yaw checks; the coax wobbles more in yaw (see its lesson). */
  const yawRules = (tolerance: number) => [
    { type: "holdAltitude", altitude: 1, tolerance: 0.1, fromMs: 6000, toMs: 17000, label: "A" },
    { type: "holdHeading", heading: 0, tolerance, fromMs: 3000, toMs: 8000, label: "N" },
    { type: "holdHeading", heading: 90, tolerance, fromMs: 14000, toMs: 17000, label: "W" },
    { type: "maxTilt", maxDeg: 15, label: "T" },
  ];

  it("D5: the tricopter turns 90° on its tail servo and holds it; a reversed servo fails", async () => {
    allPass(await check("drone-tricopter", 22000, yawRules(5)));
    const wrong = await check("drone-tricopter", 22000, yawRules(5), [
      "const float SERVO_SIGN = 1;",
      "const float SERVO_SIGN = -1;",
    ]);
    expect(wrong["holdHeadingN"]!.passed && wrong["holdHeadingW"]!.passed).toBe(false);
  });

  it("D7: the coax hovers at 1 m, then yaws 90°; tilting against the lean flips it", async () => {
    allPass(await check("drone-coaxial", 22000, yawRules(10)));
    const wrong = await check("drone-coaxial", 22000, yawRules(10), [
      "const float VECTOR_SIGN = 1;",
      "const float VECTOR_SIGN = -1;",
    ]);
    expect(wrong["maxTiltT"]!.passed).toBe(false);
  });
});
