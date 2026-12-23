import {
  IDENTITY_Q,
  parseRobotSpec,
  place,
  placeParts,
  sub,
  type PlacedPrimitive,
  type RobotSpec,
} from "@iotsprout/robot";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { instancePartModel, loadPartModel } from "./partModels";

/*
 * Robot visuals (plan section 4). Every part is first drawn from the same primitives its
 * colliders are built from (packages/robot geometry), then replaced by its detailed model,
 * generated in Blender from those same primitives (tools/blender), so what the learner sees
 * stays where the physics is. Geometries and materials are shared and cached.
 */

const geometries = new Map<string, THREE.BufferGeometry>();
const materials = new Map<string, THREE.Material>();

/** Segments for round shapes: fewer in the light mode. */
const segments = (light: boolean) => (light ? 12 : 28);

function geometryOf(p: PlacedPrimitive["prim"], light: boolean): THREE.BufferGeometry {
  const key = JSON.stringify([
    p.shape,
    "size" in p ? p.size : 0,
    "radius" in p ? p.radius : 0,
    "height" in p ? p.height : 0,
    "tube" in p ? p.tube : 0,
    "points" in p ? p.points : 0,
    light,
  ]);
  const hit = geometries.get(key);
  if (hit) return hit;
  const n = segments(light);
  let g: THREE.BufferGeometry;
  switch (p.shape) {
    case "box":
      g = new THREE.BoxGeometry(...p.size);
      break;
    case "cylinder":
      g = new THREE.CylinderGeometry(p.radius, p.radius, p.height, n);
      break;
    case "cone":
      g = new THREE.ConeGeometry(p.radius, p.height, n);
      break;
    case "sphere":
      g = new THREE.SphereGeometry(p.radius, n, Math.max(8, n / 2));
      break;
    case "capsule":
      g = new THREE.CapsuleGeometry(p.radius, p.height, Math.max(4, n / 4), n);
      break;
    case "torus":
      // three's torus lies in x-y; the robot's lies in x-z (axis +y).
      g = new THREE.TorusGeometry(p.radius, p.tube, Math.max(6, n / 3), n).rotateX(Math.PI / 2);
      break;
    case "extrude": {
      // Points are [x, z]; extrude along y, centred on y = 0. Shape y = -z so that after
      // rotating -90° about x the polygon's second coordinate lands on +z.
      const shape = new THREE.Shape(p.points.map(([x, z]) => new THREE.Vector2(x, -z)));
      g = new THREE.ExtrudeGeometry(shape, { depth: p.height, bevelEnabled: false })
        .rotateX(-Math.PI / 2)
        .translate(0, -p.height / 2, 0);
      break;
    }
  }
  geometries.set(key, g);
  return g;
}

export function material(color: string, light: boolean): THREE.Material {
  const key = `${color}:${light}`;
  let m = materials.get(key);
  if (!m) {
    m = light
      ? new THREE.MeshLambertMaterial({ color })
      : new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1 });
    materials.set(key, m);
  }
  return m;
}

/*
 * Custom shapes a robot adds to a body (frames, beams, plates) have no catalog model, so they
 * get a styled look here instead: rounded edges, a material picked from the colour (brushed
 * aluminium for the frame grey, satin metal for greys, plastic otherwise), and the dark slots
 * of a 2020 extrusion on long square aluminium bars.
 */
const ALU = new Set(["#b8bec6", "#bdc3c7", "#c0c0c0", "#d0d0d0", "#dcdde1", "#7f8c8d", "#a8a29e"]);
const styled = new Map<string, THREE.Material>();

function styledMaterial(color: string): THREE.Material {
  let m = styled.get(color);
  if (!m) {
    const c = new THREE.Color(color);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    const metal = ALU.has(color.toLowerCase()) || (hsl.s < 0.08 && hsl.l > 0.35);
    m = new THREE.MeshPhysicalMaterial({
      // Darken metals a touch: the studio environment otherwise washes them out to white.
      color: metal ? c.clone().multiplyScalar(0.72) : c,
      metalness: metal ? 0.6 : 0.05,
      roughness: metal ? 0.5 : 0.45,
      clearcoat: metal ? 0 : 0.4,
      clearcoatRoughness: 0.2,
    });
    styled.set(color, m);
  }
  return m;
}

const slotMat = new THREE.MeshStandardMaterial({ color: "#151515", roughness: 0.8 });

function customMesh(p: PlacedPrimitive): THREE.Object3D {
  const prim = p.prim;
  if (prim.shape !== "box") {
    const mesh = new THREE.Mesh(geometryOf(prim, false), styledMaterial(prim.color));
    mesh.position.set(...p.at);
    mesh.quaternion.set(...p.rot);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
  const [sx, sy, sz] = prim.size;
  const small = Math.min(sx, sy, sz);
  const key = `rbox:${sx}:${sy}:${sz}`;
  let g = geometries.get(key);
  if (!g) {
    g = new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(0.0015, small * 0.18));
    geometries.set(key, g);
  }
  const group = new THREE.Group();
  const body = new THREE.Mesh(g, styledMaterial(prim.color));
  body.castShadow = body.receiveShadow = true;
  group.add(body);
  // A long square aluminium bar reads as 2020 extrusion: a dark slot down each long face.
  const dims = [sx, sy, sz];
  const long = dims.indexOf(Math.max(...dims));
  const others = dims.filter((_, i) => i !== long);
  if (
    ALU.has(prim.color.toLowerCase()) &&
    dims[long]! > 4 * Math.max(...others) &&
    Math.abs(others[0]! - others[1]!) < 0.25 * Math.max(...others)
  ) {
    const side = Math.max(...others);
    for (const axis of [0, 1, 2]) {
      if (axis === long) continue;
      for (const sign of [-1, 1]) {
        const size: [number, number, number] = [0, 0, 0];
        size[long] = dims[long]! * 0.98;
        size[axis] = 0.0004;
        size[3 - long - axis] = side * 0.3;
        const slot = new THREE.Mesh(new THREE.BoxGeometry(...size), slotMat);
        slot.position.setComponent(axis, (sign * dims[axis]!) / 2);
        group.add(slot);
      }
    }
  }
  group.position.set(...p.at);
  group.quaternion.set(...p.rot);
  return group;
}

function primitiveMesh(p: PlacedPrimitive, light: boolean): THREE.Mesh {
  const mesh = new THREE.Mesh(geometryOf(p.prim, light), material(p.prim.color, light));
  mesh.position.set(...p.at);
  mesh.quaternion.set(...p.rot);
  mesh.castShadow = !light;
  return mesh;
}

/**
 * One group per body, in the body's own frame, keyed by body id. Each catalog part is its own
 * sub-group at the part's pose: drawn from its primitives at once, then (unless `light`)
 * swapped for its detailed model (partModels.ts) when that has loaded. Custom shapes a robot
 * adds to a body have no model; they get the styled look of customMesh().
 */
export function robotMeshes(input: unknown, light: boolean): Map<string, THREE.Group> {
  let spec: RobotSpec;
  try {
    spec = parseRobotSpec(input as Parameters<typeof parseRobotSpec>[0]);
  } catch {
    return new Map(); // the worker reports the error; draw nothing
  }
  const placed = placeParts(spec);
  const out = new Map<string, THREE.Group>();
  for (const b of spec.bodies) {
    const group = new THREE.Group();
    group.name = b.id;
    for (const p of placed) {
      if (p.body !== b.id) continue;
      const part = new THREE.Group();
      part.name = p.instance.id;
      part.position.set(...sub(p.at, b.at));
      part.quaternion.set(...p.rot);
      for (const g of p.def.geometry)
        part.add(primitiveMesh(place(g, [0, 0, 0], IDENTITY_Q), light));
      group.add(part);
      if (!light)
        void loadPartModel(p.def.id).then((model) => {
          if (!model) return;
          part.clear();
          part.add(instancePartModel(model, true));
        });
    }
    for (const c of b.custom) {
      const placedShape = place(c, [0, 0, 0], IDENTITY_Q);
      group.add(light ? primitiveMesh(placedShape, true) : customMesh(placedShape));
    }
    out.set(b.id, group);
  }
  return out;
}
