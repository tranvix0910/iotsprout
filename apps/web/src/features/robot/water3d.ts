import type { WorldSpec } from "@iotsprout/world/spec";
import * as THREE from "three";

/*
 * Procedural water for boat and underwater sandboxes (T15.23): a surface whose small ripples
 * and colour are drawn by our own shader (no textures or downloaded models), a tinted volume
 * below it that gets darker with depth, and a buoy on each goal zone. The ripples are only
 * drawn: the physics water is flat (packages/world forces/buoyancy.ts).
 */

const SURFACE_VERT = /* glsl */ `
uniform float uTime;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  // Two crossing ripple trains, 2 mm high.
  float a = sin(w.x * 6.0 + uTime * 1.7) * 0.0012 + sin(w.z * 4.3 - uTime * 1.3) * 0.0008;
  w.y += a;
  float dx = cos(w.x * 6.0 + uTime * 1.7) * 6.0 * 0.0012;
  float dz = -cos(w.z * 4.3 - uTime * 1.3) * 4.3 * 0.0008;
  vNormal = normalize(vec3(-dx, 1.0, -dz) + vec3(0.0, 0.0, 0.0));
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const SURFACE_FRAG = /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSky;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec3 view = normalize(cameraPosition - vWorld);
  // Schlick's fresnel: grazing views reflect the sky, steep ones see into the water.
  float f = 0.02 + 0.98 * pow(1.0 - max(dot(view, vNormal), 0.0), 5.0);
  vec3 c = mix(uShallow, uSky, f);
  // Seen from below the surface is the bright window to the sky.
  if (cameraPosition.y < vWorld.y) c = mix(uShallow, vec3(0.75, 0.9, 1.0), 0.5);
  gl_FragColor = vec4(c, mix(0.55, 0.9, f));
}`;

/** Water surface, volume and buoys; `update` animates the ripples. */
export function waterMeshes(spec: WorldSpec, light: boolean): THREE.Group | undefined {
  const water = spec.water;
  if (!water) return undefined;
  const g = new THREE.Group();
  g.name = "water";
  const [fx, fz] = spec.floor.size;
  const [[x0, z0], [x1, z1]] = water.area ?? [
    [-fx / 2, -fz / 2],
    [fx / 2, fz / 2],
  ];
  const sx = Math.abs(x1 - x0),
    sz = Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2;
  const segs = light ? 1 : Math.min(200, Math.ceil(Math.max(sx, sz) * 12));
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(sx, sz, segs, segs).rotateX(-Math.PI / 2),
    light
      ? new THREE.MeshBasicMaterial({ color: "#2b6cb0", transparent: true, opacity: 0.5 })
      : new THREE.ShaderMaterial({
          vertexShader: SURFACE_VERT,
          fragmentShader: SURFACE_FRAG,
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
          uniforms: {
            uTime: { value: 0 },
            uDeep: { value: new THREE.Color("#0b3d5c") },
            uShallow: { value: new THREE.Color("#1f6f8b") },
            uSky: { value: new THREE.Color("#a9cce3") },
          },
        }),
  );
  surface.name = "water-surface";
  surface.position.set(cx, water.level, cz);
  surface.renderOrder = 2;
  g.add(surface);
  // The volume under the surface: a box whose bottom is darker than its top (vertex colours),
  // so the deep end of a dive tank looks darker as the robot goes down.
  const vol = new THREE.BoxGeometry(sx, water.level, sz, 1, 4, 1);
  const pos = vol.getAttribute("position");
  const colors: number[] = [];
  const top = new THREE.Color("#2e86c1"),
    deep = new THREE.Color("#0b2233");
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) + water.level / 2) / water.level;
    // Light falls off about exponentially with depth (Beer–Lambert); 1 m halves it here.
    const k = Math.pow(0.5, (1 - t) * water.level);
    const c = deep.clone().lerp(top, k);
    colors.push(c.r, c.g, c.b);
  }
  vol.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const volume = new THREE.Mesh(
    vol,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.BackSide,
    }),
  );
  volume.name = "water-volume";
  volume.position.set(cx, water.level / 2, cz);
  g.add(volume);
  // A buoy (float and a short pole) on each goal zone.
  for (const goal of spec.goals) {
    const buoy = new THREE.Group();
    const float = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 16, 12),
      new THREE.MeshStandardMaterial({ color: goal.color, roughness: 0.5 }),
    );
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.006, 0.25, 8),
      new THREE.MeshStandardMaterial({ color: "#f5f5f4" }),
    );
    pole.position.y = 0.13;
    buoy.add(float, pole);
    buoy.position.set(goal.center[0], water.level + 0.02, goal.center[1]);
    buoy.name = `buoy:${goal.id}`;
    g.add(buoy);
  }
  return g;
}

/** Animates the ripples to the run's simulated time, seconds. */
export function updateWater(g: THREE.Object3D | undefined, seconds: number): void {
  const s = g?.getObjectByName("water-surface") as THREE.Mesh | undefined;
  const m = s?.material as THREE.ShaderMaterial | undefined;
  if (m?.uniforms?.uTime) m.uniforms.uTime.value = seconds;
}

/**
 * Underwater fog for the camera: the deeper the camera, the denser and darker the fog, so a
 * diving ROV sees its surroundings fade as real water absorbs light.
 */
const fog = new THREE.Fog("#1b4f72", 0.05, 6);
const SHALLOW = new THREE.Color("#1b4f72");
const DEEP = new THREE.Color("#06141f");

export function underwaterFog(spec: WorldSpec | undefined, cameraY: number): THREE.Fog | null {
  const level = spec?.water?.level;
  if (level === undefined || cameraY >= level) return null;
  const depth = level - cameraY;
  fog.color.copy(SHALLOW).lerp(DEEP, Math.min(1, depth / 3));
  fog.far = Math.max(1.5, 6 - depth * 1.5);
  return fog;
}
