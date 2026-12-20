"use client";
import { partDef, pinPoint, type Part, type Project, type Wire } from "@iotsprout/circuit";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { wireColor } from "./colors";

/*
 * The circuit in 3D (the Circuit tab's 3D view). Every part is its Blender model
 * (tools/blender/circuit.py, one /models/circuit/<type>.glb each) placed where it sits on the 2D
 * canvas, at 1 canvas px = 0.25 mm, so the layout, rotations and wires match the 2D view. Wires
 * arc between their pins through their bend points. While the sketch runs, LEDs and segments
 * light from the same live values the 2D canvas draws, and servo horns turn.
 */

export const PX = 0.00025;

let loader: GLTFLoader | undefined;
const cache = new Map<string, Promise<THREE.Object3D | undefined>>();

function circuitModel(type: string): Promise<THREE.Object3D | undefined> {
  if (!loader) {
    const draco = new DRACOLoader();
    // Served from public/draco/ (the CSP allows 'self' only).
    draco.setDecoderPath("/draco/");
    loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
  }
  let p = cache.get(type);
  if (!p) {
    p = loader
      .loadAsync(`/models/circuit/${encodeURIComponent(type)}.glb`)
      .then((g) => {
        g.scene.traverse((o) => {
          if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
        });
        return g.scene as THREE.Object3D;
      })
      .catch(() => undefined);
    cache.set(type, p);
  }
  return p;
}

const LED_COLORS: Record<string, string> = {
  red: "#ff2a2a",
  green: "#22e05a",
  blue: "#3b82ff",
  yellow: "#ffd21f",
  orange: "#ff8a1f",
  white: "#f5f5ff",
  purple: "#b14bff",
};

/** A model copy with its own glow materials, so each LED lights on its own (and in its colour). */
function instance(model: THREE.Object3D, tint?: string): THREE.Object3D {
  const copy = model.clone(true);
  copy.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    if (m.name?.startsWith("glow_") || o.name.startsWith("glow")) {
      const own = m.clone();
      if (tint) own.color.set(tint);
      own.userData.base = own.color.clone();
      o.material = own;
    }
  });
  return copy;
}

/** Where a part's model goes: its top-left corner at the canvas position, turned about its centre. */
export function partTransform(part: Part, width: number, height: number) {
  const cx = (part.x + width / 2) * PX;
  const cz = (part.y + height / 2) * PX;
  return { cx, cz, w: width * PX, d: height * PX, angle: (-part.rotation * Math.PI) / 180 };
}

/** The 3D path of a wire: up from each pin, through its bend points at a height, back down. */
export function wirePath(
  from: [number, number],
  to: [number, number],
  bends: [number, number][],
  lift: number,
): THREE.Vector3[] {
  const pts: [number, number][] = [from, ...bends, to];
  const out: THREE.Vector3[] = [new THREE.Vector3(from[0] * PX, 0.0005, from[1] * PX)];
  pts.forEach(([x, z], i) => {
    const h = i === 0 || i === pts.length - 1 ? lift * 0.7 : lift;
    out.push(new THREE.Vector3(x * PX, h, z * PX));
  });
  out.push(new THREE.Vector3(to[0] * PX, 0.0005, to[1] * PX));
  return out;
}

function pinOf(project: Project, end: Wire["from"]): [number, number] | undefined {
  const part = project.parts.find((p) => p.id === end.part);
  if (!part) return undefined;
  const def = partDef(part.type);
  const pin = def.pins.find((p) => p.name === end.pin);
  return pin ? pinPoint(part, def, pin) : undefined;
}

/** Is this part's glow lit, from the live values the 2D canvas uses? */
function litOf(type: string, live: Record<string, unknown> | undefined, name: string): number {
  if (!live) return 0;
  if (type === "led") return live.value ? 1 : 0;
  if (type === "rgb-led")
    return Number(live.ledRed ?? 0) + Number(live.ledGreen ?? 0) + Number(live.ledBlue ?? 0) > 0
      ? 1
      : 0;
  if (type === "led-bar-graph") {
    const i = Number(/glow(\d+)/.exec(name)?.[1] ?? -1);
    return Array.isArray(live.values) && live.values[i] ? 1 : 0;
  }
  if (type.startsWith("7segment")) {
    const seg = /glow_\d+_(\w+)/.exec(name)?.[1];
    const order = ["A", "B", "C", "D", "E", "F", "G", "DP"];
    return Array.isArray(live.values) && seg && live.values[order.indexOf(seg)] ? 1 : 0;
  }
  if (name === "glow_led") return live.led ? 1 : 0;
  return live.value || live.on || live.led ? 1 : 0;
}

function PartModel({ part, live }: { part: Part; live: Record<string, unknown> | undefined }) {
  const group = useRef<THREE.Group>(null);
  const def = partDef(part.type);
  const t = partTransform(part, def.width, def.height);
  useEffect(() => {
    let live_ = true;
    void circuitModel(part.type).then((m) => {
      const g = group.current;
      if (!m || !g || !live_) return;
      g.clear();
      const color = part.type === "led" ? LED_COLORS[String(part.props.color ?? "red")] : undefined;
      const copy = instance(m, color);
      // Models have their top-left corner at the origin; centre them so rotation is about the middle.
      copy.position.set(-t.w / 2, 0, -t.d / 2);
      g.add(copy);
    });
    return () => {
      live_ = false;
    };
  }, [part.type, part.props.color, t.w, t.d]);
  // Live state: glow and servo horn angle.
  useEffect(() => {
    const g = group.current;
    if (!g) return;
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const m = o.material as THREE.MeshStandardMaterial;
        if (m.userData.base) {
          const on = litOf(part.type, live, o.name);
          m.emissive = (m.userData.base as THREE.Color).clone();
          m.emissiveIntensity = on ? 2.2 : 0;
          m.color = (m.userData.base as THREE.Color).clone().multiplyScalar(on ? 1 : 0.35);
        }
      }
      if (o.name === "horn" && live && typeof live.angle === "number") {
        o.rotation.y = ((live.angle - 90) * Math.PI) / 180;
      }
    });
  }, [live, part.type]);
  return <group ref={group} position={[t.cx, 0, t.cz]} rotation={[0, t.angle, 0]} />;
}

function Wires({ project }: { project: Project }) {
  const meshes = useMemo(() => {
    return project.wires.flatMap((w, i) => {
      const a = pinOf(project, w.from);
      const b = pinOf(project, w.to);
      if (!a || !b) return [];
      const len = Math.hypot(a[0] - b[0], a[1] - b[1]) * PX;
      const lift = Math.min(0.03, 0.006 + len * 0.12) + (i % 4) * 0.0008;
      const curve = new THREE.CatmullRomCurve3(
        wirePath(a, b, w.points, lift),
        false,
        "centripetal",
      );
      const geo = new THREE.TubeGeometry(
        curve,
        Math.max(24, w.points.length * 12),
        0.00045,
        8,
        false,
      );
      return [{ id: w.id, geo, color: wireColor(w.color) }];
    });
  }, [project]);
  useEffect(() => () => meshes.forEach((m) => m.geo.dispose()), [meshes]);
  return (
    <>
      {meshes.map((m) => (
        <mesh key={m.id} geometry={m.geo} castShadow>
          <meshStandardMaterial color={m.color} roughness={0.45} />
        </mesh>
      ))}
    </>
  );
}

export default function Circuit3D({
  project,
  live,
}: {
  project: Project;
  live: Record<string, Record<string, unknown>> | undefined;
}) {
  // Frame the camera on the parts.
  const bounds = useMemo(() => {
    let x0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      z1 = -Infinity;
    for (const p of project.parts) {
      const d = partDef(p.type);
      x0 = Math.min(x0, p.x);
      z0 = Math.min(z0, p.y);
      x1 = Math.max(x1, p.x + d.width);
      z1 = Math.max(z1, p.y + d.height);
    }
    if (!Number.isFinite(x0)) return { cx: 0, cz: 0, size: 0.1 };
    return {
      cx: ((x0 + x1) / 2) * PX,
      cz: ((z0 + z1) / 2) * PX,
      size: Math.max(x1 - x0, z1 - z0) * PX,
    };
  }, [project.parts]);
  const dist = Math.max(0.1, bounds.size * 1.6);
  return (
    <Canvas
      data-testid="circuit-3d"
      shadows
      dpr={[1, 2]}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      camera={{
        position: [bounds.cx, dist * 0.8, bounds.cz + dist * 0.75],
        fov: 40,
        near: 0.002,
        far: 20,
      }}
    >
      <color attach="background" args={["#1c1917"]} />
      <hemisphereLight args={["#ffffff", "#57534e", 0.5]} />
      <directionalLight
        position={[bounds.cx + 0.3, 0.6, bounds.cz + 0.2]}
        intensity={1.3}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0002}
        shadow-camera-left={-bounds.size}
        shadow-camera-right={bounds.size}
        shadow-camera-top={bounds.size}
        shadow-camera-bottom={-bounds.size}
      />
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={3} position={[0, 5, -4]} scale={[10, 4, 1]} />
        <Lightformer
          form="rect"
          intensity={1.5}
          position={[-5, 2, 1]}
          rotation-y={Math.PI / 2}
          scale={[6, 3, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1}
          position={[5, 1.5, 2]}
          rotation-y={-Math.PI / 2}
          scale={[6, 2, 1]}
        />
      </Environment>
      {/* The desk: a dark mat under the circuit. */}
      <mesh rotation-x={-Math.PI / 2} position={[bounds.cx, -0.0006, bounds.cz]} receiveShadow>
        <planeGeometry args={[bounds.size * 3 + 0.2, bounds.size * 3 + 0.2]} />
        <meshStandardMaterial color="#26302b" roughness={0.9} />
      </mesh>
      <ContactShadows
        position={[bounds.cx, -0.0004, bounds.cz]}
        scale={bounds.size * 2 + 0.1}
        blur={2.5}
        opacity={0.5}
        far={0.05}
      />
      {project.parts.map((p) => (
        <PartModel key={p.id} part={p} live={live?.[p.id]} />
      ))}
      <Wires project={project} />
      <OrbitControls
        makeDefault
        target={[bounds.cx, 0, bounds.cz]}
        maxPolarAngle={Math.PI / 2.05}
      />
    </Canvas>
  );
}
