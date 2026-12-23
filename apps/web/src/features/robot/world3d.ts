import { linePoints, rampCorners, type WorldSpec } from "@iotsprout/world/spec";
import * as THREE from "three";
import { material } from "./meshes";
import { waterMeshes } from "./water3d";

/*
 * Procedural meshes for a sandbox (WorldSpec): the floor, painted lines as flat ribbons, walls,
 * obstacles, goal zones, and the shapes of movable and scripted bodies (posed every frame from
 * the worker's pose buffer, like the robot's bodies).
 */

type Shape =
  | { shape: "box"; size: [number, number, number] }
  | { shape: "cylinder"; radius: number; height: number }
  | { shape: "sphere"; radius: number };

function shapeGeometry(s: Shape, light: boolean): THREE.BufferGeometry {
  const n = light ? 12 : 24;
  if (s.shape === "box") return new THREE.BoxGeometry(...s.size);
  if (s.shape === "cylinder") return new THREE.CylinderGeometry(s.radius, s.radius, s.height, n);
  return new THREE.SphereGeometry(s.radius, n, n / 2);
}

/** A flat ribbon along a polyline on the floor, `width` wide, just above y = 0. */
export function ribbon(
  points: [number, number][],
  width: number,
  closed: boolean,
): THREE.BufferGeometry {
  const pts = closed && points.length > 2 ? [...points, points[0]!] : points;
  const pos: number[] = [];
  const idx: number[] = [];
  const h = width / 2;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]!,
      b = pts[Math.min(pts.length - 1, i + 1)]!;
    let dx = b[0] - a[0],
      dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const [x, z] = pts[i]!;
    pos.push(x - dz * h, 0.0005, z + dx * h, x + dz * h, 0.0005, z - dx * h);
    if (i > 0) {
      const k = (i - 1) * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The static part of the sandbox, in world coordinates. */
export function staticWorld(spec: WorldSpec, light: boolean): THREE.Group {
  const g = new THREE.Group();
  const floor = spec.floor;
  const [sx, sz] = floor.size;
  let floorMesh: THREE.Mesh;
  if (floor.kind === "flat") {
    floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2),
      material(floor.color, light),
    );
  } else {
    // Heightfield: rows along x, cols along z, centred on the origin (as Rapier builds it).
    const geo = new THREE.PlaneGeometry(sx, sz, floor.cols - 1, floor.rows - 1).rotateX(
      -Math.PI / 2,
    );
    const p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const c = i % floor.cols,
        r = Math.floor(i / floor.cols);
      p.setY(i, floor.heights[r * floor.cols + c] ?? 0);
    }
    geo.computeVertexNormals();
    floorMesh = new THREE.Mesh(geo, material(floor.color, light));
  }
  floorMesh.receiveShadow = !light;
  floorMesh.name = "floor";
  g.add(floorMesh);
  for (const line of floor.lines)
    g.add(
      // linePoints already closes and smooths the line.
      new THREE.Mesh(ribbon(linePoints(line), line.width, false), material(line.color, light)),
    );
  for (const r of spec.ramps) {
    const c = rampCorners(r);
    // Two triangles for the slope, two for the sides, one for the front face.
    const tri = [0, 2, 4, 1, 5, 3, 0, 4, 5, 0, 5, 1, 2, 3, 5, 2, 5, 4, 0, 1, 3, 0, 3, 2];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(c.flat(), 3));
    geo.setIndex(tri);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, material(r.color, light));
    (m.material as THREE.Material).side = THREE.DoubleSide;
    m.castShadow = m.receiveShadow = !light;
    g.add(m);
  }
  for (const gate of spec.gates) {
    const post = 0.02,
      top = gate.elevation + gate.height;
    const group = new THREE.Group();
    group.position.set(gate.center[0], 0, gate.center[1]);
    group.rotation.y = (gate.heading * Math.PI) / 180;
    const mat = material(gate.color, light);
    for (const k of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(post, top + post, post), mat);
      p.position.set(0, (top + post) / 2, k * (gate.width / 2 + post / 2));
      group.add(p);
    }
    const bars =
      gate.elevation > post ? [top + post / 2, gate.elevation - post / 2] : [top + post / 2];
    for (const y of bars) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(post, post, gate.width + 2 * post), mat);
      b.position.y = y;
      group.add(b);
    }
    g.add(group);
  }
  for (const s of spec.signals) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, s.height, 8),
      material("#57534e", light),
    );
    pole.position.set(s.position[0], s.height / 2, s.position[1]);
    g.add(pole);
    const face = new THREE.Mesh(
      s.kind === "light"
        ? new THREE.BoxGeometry(0.04, 0.08, 0.04)
        : new THREE.BoxGeometry(0.008, 0.07, 0.07),
      // One material per signal: its colour follows the script every frame (signalFaces).
      new THREE.MeshBasicMaterial({ color: s.script[0]!.color }),
    );
    face.position.set(s.position[0], s.height, s.position[1]);
    face.rotation.y = (s.heading * Math.PI) / 180;
    face.name = `signal:${s.id}`;
    g.add(face);
  }
  for (const w of spec.walls) {
    const dx = w.to[0] - w.from[0],
      dz = w.to[1] - w.from[1];
    const len = Math.hypot(dx, dz);
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(len + w.thickness, w.height, w.thickness),
      material(w.color, light),
    );
    m.position.set((w.from[0] + w.to[0]) / 2, w.height / 2, (w.from[1] + w.to[1]) / 2);
    m.rotation.y = Math.atan2(-dz, dx);
    m.castShadow = m.receiveShadow = !light;
    g.add(m);
  }
  for (const sh of spec.sheets) {
    // Paper, a wooden workpiece or a build plate: tools mark its top face (marks3d.ts).
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(sh.size[0], sh.thickness, sh.size[1]),
      material(sh.color, light),
    );
    m.position.set(sh.center[0], sh.top - sh.thickness / 2, sh.center[1]);
    m.receiveShadow = !light;
    m.name = `sheet:${sh.id}`;
    g.add(m);
  }
  for (const o of spec.obstacles) {
    const m = new THREE.Mesh(shapeGeometry(o, light), material(o.color, light));
    m.position.set(...o.position);
    m.rotation.y = (o.heading * Math.PI) / 180;
    m.castShadow = m.receiveShadow = !light;
    g.add(m);
  }
  for (const goal of spec.goals) {
    const geo = goal.halfSize
      ? new THREE.PlaneGeometry(goal.halfSize[0] * 2, goal.halfSize[1] * 2)
      : new THREE.CircleGeometry(goal.radius ?? 0.1, 32);
    const m = new THREE.Mesh(
      geo.rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: goal.color,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }),
    );
    m.position.set(goal.center[0], 0.001, goal.center[1]);
    g.add(m);
  }
  // RFID floor tags: flat discs just above the floor and goal zones.
  for (const t of spec.tags) {
    const m = new THREE.Mesh(
      new THREE.CircleGeometry(t.radius, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: t.color }),
    );
    m.position.set(t.position[0], 0.002, t.position[1]);
    g.add(m);
  }
  const water = waterMeshes(spec, light);
  if (water) g.add(water);
  return g;
}

/** A launcher's foam ball (R10): 40 mm, bright so it shows in flight. */
const ballGeo = new THREE.SphereGeometry(0.02, 16, 12);
export const projectileMesh = (light: boolean) =>
  new THREE.Mesh(ballGeo, material("#facc15", light));

/** Meshes for the world's moving bodies, by the ids the worker streams. */
export function worldBodies(spec: WorldSpec, light: boolean): Map<string, THREE.Object3D> {
  const out = new Map<string, THREE.Object3D>();
  spec.movables.forEach((m, i) => {
    const mesh = new THREE.Mesh(shapeGeometry(m, light), material(m.color, light));
    mesh.castShadow = !light;
    out.set(m.id ?? `movable${i}`, mesh);
  });
  for (const s of spec.scripted) {
    const mesh = new THREE.Mesh(shapeGeometry(s, light), material(s.color, light));
    mesh.castShadow = !light;
    out.set(s.id, mesh);
  }
  for (const o of spec.opponents) out.set(o.id, opponentMesh(o.size, o.color, light));
  return out;
}

/**
 * A built-in sumo opponent (forces/opponent.ts): its box body with a darker scoop on the nose
 * and two wheels on the sides, all procedural. Only the box collides; the rest is drawn.
 */
function opponentMesh(size: [number, number, number], color: string, light: boolean) {
  const [lx, ly, lz] = size;
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(lx, ly, lz * 0.8), material(color, light));
  body.castShadow = !light;
  g.add(body);
  const scoop = new THREE.Mesh(
    new THREE.BoxGeometry(0.004, ly * 0.8, lz),
    material("#3f3f46", light),
  );
  scoop.position.set(lx / 2, -ly * 0.1, 0);
  g.add(scoop);
  const r = ly / 2;
  const wheel = new THREE.CylinderGeometry(r, r, lz * 0.1, light ? 12 : 24).rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(wheel, material("#1b1b1b", light));
    m.position.set(-lx * 0.15, 0, side * lz * 0.45);
    g.add(m);
  }
  return g;
}
