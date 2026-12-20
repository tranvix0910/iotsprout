/**
 * The aircraft starter projects fly end to end (T15.22): each compiled sketch reads the MPU6050,
 * BMP280, VL53L0X and GPS models, writes its ESCs and surface servos with Servo.h, and the
 * world's wing and rotor head models fly the airframe. Graded with the world rules, as the
 * "Airplanes and helicopters" lessons are. Needs COMPILER_URL (docs/SETUP.md).
 */
import { Checkpoints, type Project } from "@iotsprout/circuit";
import { grade } from "@iotsprout/grader";
import { prepareWorld, worldSandbox } from "@iotsprout/grader/world";
import { describe, expect, it } from "vitest";
import { AIRCRAFT_EXAMPLES } from "./aircraftSamples";
import { AIRCRAFT_RULES } from "./aircraftLessons";
import { heliSketch, trainerSketch, vtolSketch, wingSketch } from "./aircraftSketches";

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

/** Every rule's verdict by label, with its reason. */
async function check(id: keyof typeof AIRCRAFT_RULES, code?: string) {
  await prepareWorld();
  const { project } = AIRCRAFT_EXAMPLES.find((e) => e.id === id)!;
  const src = code ?? project.code;
  const cp = Checkpoints.parse(AIRCRAFT_RULES[id]);
  const r = grade({ ...project, code: src } as Project, await compile(src), cp, {
    sandbox: worldSandbox,
  });
  return Object.fromEntries(r.results.map((x) => [x.rule.label!, `${x.passed}: ${x.reason}`]));
}

const allPass = (r: Record<string, string>) =>
  expect(Object.values(r).filter((v) => !v.startsWith("true"))).toEqual([]);
const fails = (r: Record<string, string>, label: string) =>
  expect(r[label]?.startsWith("false"), JSON.stringify(r)).toBe(true);

describe.skipIf(!URL_)("aircraft starter projects", { timeout: 900_000 }, () => {
  it("D9: the trainer takes off, flies the circuit and lands in the zone; reversed ailerons crash", async () => {
    allPass(await check("aircraft-trainer"));
    fails(
      await check("aircraft-trainer", trainerSketch({ aileronSign: -1 })),
      "It flies the four corners of the circuit in order",
    );
  });

  it("D10: the flying wing climbs and circles; roll mixed backwards spirals in", async () => {
    allPass(await check("aircraft-flying-wing"));
    fails(
      await check("aircraft-flying-wing", wingSketch({ rollSign: -1 })),
      "It never comes down: above 4 m from 10 s on",
    );
  });

  it("D8: the helicopter hovers at 1 m holding its heading and lands; reversed tail feedback spins", async () => {
    allPass(await check("aircraft-helicopter"));
    fails(
      await check("aircraft-helicopter", heliSketch({ tailSign: -1 })),
      "It keeps its nose within 15° of where it took off",
    );
  });

  it("D11: the VTOL climbs as a quad and transitions to the wing; switching to the wing standing still drops", async () => {
    allPass(await check("aircraft-vtol"));
    fails(
      await check("aircraft-vtol", vtolSketch({ wingAt: 0 })),
      "It holds 8 m ± 1.5 m through the transition and on the wing",
    );
  });
});
