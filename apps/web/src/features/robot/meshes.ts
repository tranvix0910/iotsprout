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
 * adds to a body have no model and stay primitives.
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
    for (const c of b.custom) group.add(primitiveMesh(place(c, [0, 0, 0], IDENTITY_Q), light));
    out.set(b.id, group);
  }
  return out;
}
