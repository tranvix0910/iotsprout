import { readFileSync } from "node:fs";
import type { Part } from "@iotsprout/circuit";
import * as THREE from "three";
import { expect, test } from "vitest";
import { MOVING, poseControls, turnTo } from "./operate3d";

const part = (type: string, props: Part["props"], rotation: Part["rotation"] = 0): Part => ({
  id: "p",
  type,
  x: 0,
  y: 0,
  rotation,
  props,
});
const at = (x: number, z: number) => new THREE.Vector3(x, 0, z);

test("a round knob goes up when dragged right or up, and stops at both ends", () => {
  const pot = part("potentiometer", { value: 500 });
  const turn = (dx: number, dy: number) => turnTo(pot, { dx, dy }, at(0, 0), undefined);
  expect(turn(50, 0)).toBe(756);
  expect(turn(0, -50)).toBe(756);
  expect(turn(-50, 0)).toBe(244);
  expect(turn(900, 0)).toBe(1023);
  expect(turn(-900, 0)).toBe(0);
});

test("a slider follows the pointer along its track, whichever way the part is turned", () => {
  const half = { value: 0, max: 1000 };
  const none = { dx: 0, dy: 0 };
  const cm = 0.01; // the track is 28.3 mm long
  expect(turnTo(part("slide-potentiometer", half), none, at(0, 0), at(cm, 0))).toBe(353);
  expect(turnTo(part("slide-potentiometer", half, 90), none, at(0, 0), at(0, cm))).toBe(353);
  expect(turnTo(part("slide-potentiometer", half, 180), none, at(0, 0), at(-cm, 0))).toBe(353);
  expect(turnTo(part("slide-potentiometer", half), none, at(0, 0), at(0, cm))).toBe(0);
  expect(turnTo(part("slide-potentiometer", half), none, at(0, 0), undefined)).toBe(0);
});

test("moving pieces go to their place and back to rest", () => {
  const model = new THREE.Group();
  const [knob, mark] = MOVING.potentiometer!.map((name) => {
    const o = new THREE.Object3D();
    o.name = name;
    model.add(o);
    return o;
  });
  mark!.position.set(0, 1, 0);
  poseControls(model, part("potentiometer", { value: 1023 }));
  expect(mark!.position.x).toBeCloseTo(Math.SQRT1_2); // 135 degrees to the right
  expect(mark!.position.y).toBeCloseTo(-Math.SQRT1_2);
  poseControls(model, part("potentiometer", { value: 511.5 }));
  expect(mark!.position.toArray()).toEqual([0, 1, 0]);
  expect(knob!.position.toArray()).toEqual([0, 0, 0]);

  const button = new THREE.Object3D();
  button.name = "press";
  poseControls(button, part("pushbutton", { pressed: true }));
  expect(button.position.y).toBeCloseTo(-0.001);
  poseControls(button, part("pushbutton", { pressed: false }));
  expect(button.position.y).toBe(0);
});

test.each(Object.entries(MOVING))("the %s model has its moving pieces", (type, names) => {
  const glb = readFileSync(`public/models/circuit/${type}.glb`);
  const json = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
  expect(json.nodes.map((n: { name: string }) => n.name)).toEqual(expect.arrayContaining(names));
});
