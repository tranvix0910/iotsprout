import { partDef, type Part } from "@iotsprout/circuit";
import * as THREE from "three";
import { expect, test } from "vitest";
import {
  boundsOf,
  cameraPosition,
  dragTo,
  FOV,
  nearestPin,
  partOnDesk,
  pins3D,
  PX,
  toScreen,
  turnArrow,
} from "./view3d";

const parts: Part[] = [
  { id: "uno", type: "arduino-uno", x: 60, y: 60, rotation: 0, props: {} },
  { id: "led1", type: "led", x: 400, y: 60, rotation: 90, props: {} },
];
const [W, H] = [800, 600];

function cameraOn(list: Part[], aspect = W / H) {
  const b = boundsOf(list);
  const camera = new THREE.PerspectiveCamera(FOV, aspect, 0.002, 20);
  camera.position.set(...cameraPosition(b, aspect));
  camera.lookAt(b.cx, 0, b.cz);
  camera.updateMatrixWorld();
  return camera;
}

test.each([800, 300])("every pin is in a %i px wide view and is found where it is drawn", (w) => {
  const camera = cameraOn(parts, w / H);
  const pins = pins3D(parts, () => 0);
  for (const pin of pins) {
    const at = toScreen(camera, w, H, pin.at)!;
    expect(at[0]).toBeGreaterThan(0);
    expect(at[0]).toBeLessThan(w);
    expect(nearestPin(pins, camera, w, H, at, 9)).toBe(pin);
  }
});

test("no pin is found outside the radius, or behind the camera", () => {
  const camera = cameraOn(parts);
  const pins = pins3D(parts, () => 0);
  expect(nearestPin(pins, camera, W, H, [1, 1], 9)).toBeUndefined();
  expect(toScreen(camera, W, H, camera.position.clone().multiplyScalar(2))).toBeUndefined();
});

test("a dragged part follows the pointer and snaps to the 2D grid", () => {
  const from = new THREE.Vector3(0, 0, 0);
  expect(dragTo([60, 60], from, new THREE.Vector3(23 * PX, 0, -18 * PX))).toEqual([80, 40]);
});

test("a part is found anywhere in its place on the desk, turned parts too", () => {
  const def = partDef("resistor");
  const [cx, cy] = [200 + def.width / 2, 100 + def.height / 2];
  const at = (x: number, y: number) => new THREE.Vector3(x * PX, 0, y * PX);
  const turned: Part = { id: "r1", type: "resistor", x: 200, y: 100, rotation: 90, props: {} };
  const end = def.width / 2 - 1; // near the end of the long side
  expect(partOnDesk([turned], at(cx, cy + end))?.id).toBe("r1");
  expect(partOnDesk([turned], at(cx + end, cy))).toBeUndefined();
  expect(partOnDesk([{ ...turned, rotation: 0 }], at(cx + end, cy))?.id).toBe("r1");
});

test("arrow keys follow the camera in quarter turns", () => {
  const up = (azimuth: number) => turnArrow([0, -1], azimuth).map((v) => v + 0);
  expect(up(0)).toEqual([0, -1]);
  // The camera stands to the right (+x) and looks left, so "up" is towards -x.
  expect(up(Math.PI / 2)).toEqual([-1, 0]);
  expect(up(Math.PI)).toEqual([0, 1]);
  expect(up(-Math.PI / 2 + 0.2)).toEqual([1, 0]);
});

test("an empty circuit still has a view", () => {
  expect(boundsOf([])).toEqual({ cx: 0, cz: 0, size: 0.1 });
});
