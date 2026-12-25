import { partDef, pinPoint, type Part, type PinRef } from "@iotsprout/circuit";
import * as THREE from "three";
import { snap, type Point } from "./geometry";

/** Metres per canvas pixel: the 3D view shows the 2D canvas at 0.25 mm a pixel. */
export const PX = 0.00025;

/** The middle and the size, in metres, of the area the parts cover. */
export function boundsOf(parts: Part[]) {
  if (!parts.length) return { cx: 0, cz: 0, size: 0.1 };
  const boxes = parts.map((p) => ({ p, d: partDef(p.type) }));
  const x0 = Math.min(...boxes.map(({ p }) => p.x));
  const z0 = Math.min(...boxes.map(({ p }) => p.y));
  const x1 = Math.max(...boxes.map(({ p, d }) => p.x + d.width));
  const z1 = Math.max(...boxes.map(({ p, d }) => p.y + d.height));
  return {
    cx: ((x0 + x1) / 2) * PX,
    cz: ((z0 + z1) / 2) * PX,
    size: Math.max(x1 - x0, z1 - z0) * PX,
  };
}
export type Bounds = ReturnType<typeof boundsOf>;

export const FOV = 40;

/** Where the camera starts: above and in front of the parts, further back in a narrow view. */
export function cameraPosition({ cx, cz, size }: Bounds, aspect: number): [number, number, number] {
  const dist = Math.max(0.1, size * Math.max(1.6, 1.3 / aspect));
  return [cx, dist * 0.8, cz + dist * 0.75];
}

/** A point in the scene as pixels from the view's top-left corner; undefined behind the camera. */
export function toScreen(
  camera: THREE.Camera,
  width: number,
  height: number,
  at: THREE.Vector3,
): Point | undefined {
  const p = at.clone().project(camera);
  if (p.z > 1) return undefined;
  return [((p.x + 1) / 2) * width, ((1 - p.y) / 2) * height];
}

export interface Pin3D {
  ref: PinRef;
  at: THREE.Vector3;
}

/** Every pin of the parts; `heightOf` says how high the contacts of a part type are. */
export function pins3D(parts: Part[], heightOf: (type: string) => number): Pin3D[] {
  return parts.flatMap((part) => {
    const def = partDef(part.type);
    return def.pins.map((pin) => {
      const [x, y] = pinPoint(part, def, pin);
      return {
        ref: { part: part.id, pin: pin.name },
        at: new THREE.Vector3(x * PX, heightOf(part.type), y * PX),
      };
    });
  });
}

/**
 * The pin closest to a point on screen, within `radius` pixels. It is found on screen and not by
 * hitting a shape, so a small pin, or one behind a part, is as easy to click as any other.
 */
export function nearestPin(
  pins: Pin3D[],
  camera: THREE.Camera,
  width: number,
  height: number,
  [sx, sy]: Point,
  radius: number,
): Pin3D | undefined {
  let best: Pin3D | undefined;
  let bestD = radius;
  for (const pin of pins) {
    const p = toScreen(camera, width, height, pin.at);
    const d = p ? Math.hypot(p[0] - sx, p[1] - sy) : Infinity;
    if (d <= bestD) [best, bestD] = [pin, d];
  }
  return best;
}

/** The topmost part whose place on the desk holds this point, so thin parts are easy to grab. */
export function partOnDesk(parts: Part[], at: THREE.Vector3): Part | undefined {
  return parts.findLast((part) => {
    const def = partDef(part.type);
    const dx = at.x / PX - part.x - def.width / 2;
    const dy = at.z / PX - part.y - def.height / 2;
    const [w, h] = part.rotation % 180 ? [def.height, def.width] : [def.width, def.height];
    return Math.abs(dx) <= w / 2 && Math.abs(dy) <= h / 2;
  });
}

/** Where a part goes when the point that was grabbed at `from` is now at `to` (metres). */
export const dragTo = (part: Point, from: THREE.Vector3, to: THREE.Vector3): Point => [
  snap(part[0] + (to.x - from.x) / PX),
  snap(part[1] + (to.z - from.z) / PX),
];

/** Turns an arrow key's direction so that "up" is away from the camera, in quarter turns. */
export function turnArrow([dx, dy]: Point, azimuth: number): Point {
  const quarter = Math.round(azimuth / (Math.PI / 2)) * (Math.PI / 2);
  const [cos, sin] = [Math.round(Math.cos(quarter)), Math.round(Math.sin(quarter))];
  return [dx * cos + dy * sin, dy * cos - dx * sin];
}
