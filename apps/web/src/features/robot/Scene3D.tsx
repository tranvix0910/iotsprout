"use client";
import { signalAt, worldSpec, type WorldSpec } from "@iotsprout/world/spec";
import { Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { bodyPose, type Frame } from "./frames";
import { orbitKey } from "./cameraKeys";
import { robotMeshes } from "./meshes";
import type { RobotRun } from "./run";
import type { CameraMode, Overlays } from "./SandboxView";
import { drawMarks } from "./marks3d";
import { underwaterFog, updateWater } from "./water3d";
import { projectileMesh, staticWorld, worldBodies } from "./world3d";

/**
 * The 3D view of a sandbox run (T15.7): the procedural world and robot, posed every animation
 * frame from the latest frame the worker sent (or the frame the timeline points at), with the
 * chosen camera and overlays. Reports its frame rate through `onFps` for the status bar and
 * the performance check.
 */
export default function Scene3D(props: {
  run: RobotRun;
  robot: unknown;
  world: unknown;
  camera: CameraMode;
  overlays: Overlays;
  light: boolean;
  /** The timeline's time, or undefined to follow the live run. */
  at: number | undefined;
  onFps(fps: number): void;
  onContextLost(): void;
  /** The focusable panel whose J/L, I/K, U/O keys move the orbit camera (cameraKeys.ts). */
  keyTarget?: RefObject<HTMLElement | null>;
}) {
  const { light } = props;
  // R3F disposes the renderer with forceContextLoss() when this view unmounts (e.g. switching
  // to the top-down view); that is not a real context loss, so ignore events after unmount.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return (
    <Canvas
      data-testid="scene3d"
      shadows={!light}
      dpr={light ? 1 : [1, 2]}
      gl={{
        antialias: !light,
        powerPreference: light ? "low-power" : "high-performance",
        toneMapping: light ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.05,
      }}
      camera={{ position: [0.9, 0.7, 0.9], fov: 50, near: 0.01, far: 500 }}
      onCreated={({ gl }) =>
        gl.domElement.addEventListener(
          "webglcontextlost",
          () => mounted.current && props.onContextLost(),
          {
            once: true,
          },
        )
      }
    >
      <color attach="background" args={["#1c1917"]} />
      <hemisphereLight args={["#ffffff", "#57534e", light ? 1.6 : 0.5]} />
      {!light && (
        <>
          {/*
            A studio environment built from light panels in code (no HDRI file to download):
            it gives metal and glossy plastic something to reflect, which flat lights cannot.
            Rendered once into an environment map, so it costs nothing per frame.
          */}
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
            <Lightformer form="ring" intensity={2} position={[2, 4, 4]} scale={2} />
          </Environment>
          <directionalLight
            position={[3, 5, 2]}
            intensity={1.4}
            castShadow
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0002}
            shadow-normalBias={0.02}
            shadow-camera-left={-3}
            shadow-camera-right={3}
            shadow-camera-top={3}
            shadow-camera-bottom={-3}
          />
        </>
      )}
      <SceneContent {...props} />
      <FpsProbe onFps={props.onFps} />
    </Canvas>
  );
}

function parseWorld(world: unknown): WorldSpec | undefined {
  const r = worldSpec.safeParse(world);
  return r.success ? r.data : undefined;
}

function SceneContent({
  run,
  robot,
  world,
  camera,
  overlays,
  light,
  at,
  keyTarget,
}: Parameters<typeof Scene3D>[0]) {
  const spec = useMemo(() => parseWorld(world), [world]);
  const ground = useMemo(() => (spec ? staticWorld(spec, light) : undefined), [spec, light]);
  const parts = useMemo(() => {
    const m = new Map<string, THREE.Object3D>(robotMeshes(robot, light));
    // The other robots of a several-robot sandbox (T15.27) stream as "r1:chassis"...
    for (let i = 1; i <= (spec?.fleet.length ?? 0); i++)
      for (const [id, o] of robotMeshes(robot, light)) m.set(`r${i}:${id}`, o);
    if (spec) for (const [id, o] of worldBodies(spec, light)) m.set(id, o);
    return m;
  }, [robot, spec, light]);
  const root = useRef<THREE.Group>(null);
  const overlay = useRef<THREE.Group>(null);
  const marks = useRef<THREE.Group>(null);
  const drawn = useRef({ version: -1, at: undefined as number | undefined });
  const controls = useRef<{ target: THREE.Vector3; update(): void } | null>(null);
  const { camera: cam } = useThree();

  // Keyboard orbit, for people who cannot drag (T15.31).
  useEffect(() => {
    const el = keyTarget?.current;
    if (!el || camera !== "orbit") return;
    const down = (e: KeyboardEvent) => {
      const c = controls.current;
      if (!c || e.altKey || e.ctrlKey || e.metaKey) return;
      const o = cam.position.clone().sub(c.target);
      const next = orbitKey(e.code, [o.x, o.y, o.z]);
      if (!next) return;
      e.preventDefault();
      cam.position.copy(c.target).add(new THREE.Vector3(...next));
      c.update();
    };
    el.addEventListener("keydown", down);
    return () => el.removeEventListener("keydown", down);
  }, [keyTarget, camera, cam]);

  // Bodies appear once the worker has told which ids it streams.
  useEffect(() => {
    const g = root.current;
    if (!g) return;
    g.clear();
    for (const o of parts.values()) g.add(o);
  }, [parts]);

  const tmp = useMemo(
    () => ({ v: new THREE.Vector3(), q: new THREE.Quaternion(), f: new THREE.Vector3() }),
    [],
  );

  useFrame((state) => {
    const frame: Frame | undefined = at === undefined ? run.log.latest : run.log.at(at);
    if (!frame) return;
    const bodies = run.log.bodies;
    bodies.forEach((b, i) => {
      let o = parts.get(b.id);
      // Bodies a force model made (a launcher's balls) get their mesh on first sight.
      if (!o && b.kind === "projectile" && root.current) {
        o = projectileMesh(light);
        parts.set(b.id, o);
        root.current.add(o);
      }
      if (!o) return;
      const p = bodyPose(frame.poses, i);
      o.position.set(...p.position);
      o.quaternion.set(...p.quaternion);
      o.visible = true;
    });
    const chassis = bodies.findIndex((b) => b.kind === "chassis");
    if (chassis >= 0) followCamera(camera, cam, controls.current, frame, chassis, tmp);
    if (overlay.current) drawOverlays(overlay.current, overlays, frame, run, at);
    if (spec?.water) {
      updateWater(ground, frame.ms / 1000);
      state.scene.fog = underwaterFog(spec, state.camera.position.y);
    }
    // Pen ink, cuts and filament, rebuilt when a mark is added or the timeline moves.
    const d = drawn.current;
    if (marks.current && (d.version !== run.marks.version || d.at !== at)) {
      drawMarks(marks.current, run.marks.until(at ?? Infinity));
      d.version = run.marks.version;
      d.at = at;
    }
    // Traffic lights and signs show their script's phase at the frame's simulated time.
    if (ground && spec)
      for (const s of spec.signals) {
        const face = ground.getObjectByName(`signal:${s.id}`) as THREE.Mesh | undefined;
        (face?.material as THREE.MeshBasicMaterial | undefined)?.color.set(
          signalAt(s, frame.ms).color,
        );
      }
  });

  return (
    <>
      {ground && <primitive object={ground} />}
      <group ref={root} />
      <group ref={marks} />
      <group ref={overlay} />
      {camera === "orbit" && (
        <OrbitControls
          ref={controls as never}
          makeDefault
          enableDamping={false}
          maxPolarAngle={Math.PI / 2 - 0.02}
        />
      )}
    </>
  );
}

/** Moves the camera for the follow, first-person and top-down modes; orbit tracks the robot. */
function followCamera(
  mode: CameraMode,
  cam: THREE.Camera,
  controls: { target: THREE.Vector3; update(): void } | null,
  frame: Frame,
  i: number,
  t: { v: THREE.Vector3; q: THREE.Quaternion; f: THREE.Vector3 },
) {
  const p = bodyPose(frame.poses, i);
  t.v.set(...p.position);
  t.q.set(...p.quaternion);
  if (mode === "orbit") {
    if (controls) {
      // Keep the orbit centred on the robot while it drives.
      const d = t.f.copy(t.v).sub(controls.target);
      controls.target.add(d);
      cam.position.add(d);
      controls.update();
    }
    return;
  }
  // The robot's forward (+x), flattened so the chase camera does not roll with the chassis.
  t.f.set(1, 0, 0).applyQuaternion(t.q).setY(0).normalize();
  if (mode === "follow") {
    cam.position.set(t.v.x - t.f.x * 0.6, t.v.y + 0.35, t.v.z - t.f.z * 0.6);
    cam.lookAt(t.v.x + t.f.x * 0.3, t.v.y, t.v.z + t.f.z * 0.3);
  } else if (mode === "first-person") {
    cam.position.set(t.v.x + t.f.x * 0.05, t.v.y + 0.08, t.v.z + t.f.z * 0.05);
    cam.lookAt(t.v.x + t.f.x * 2, t.v.y + 0.02, t.v.z + t.f.z * 2);
  } else {
    cam.position.set(t.v.x, t.v.y + 2.5, t.v.z + 0.0001);
    cam.lookAt(t.v.x, t.v.y, t.v.z);
  }
}

const rayHit = new THREE.LineBasicMaterial({ color: "#f97316" });
const rayFree = new THREE.LineBasicMaterial({ color: "#a3e635", transparent: true, opacity: 0.6 });
const trailMat = new THREE.LineBasicMaterial({ color: "#38bdf8" });
const thrustMat = new THREE.LineBasicMaterial({ color: "#facc15" });
const comMat = new THREE.MeshBasicMaterial({ color: "#e11d48", depthTest: false });
const comGeo = new THREE.SphereGeometry(0.008, 12, 8);

function line(points: number[], mat: THREE.Material): THREE.Line {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  return new THREE.Line(g, mat);
}

/** Rebuilds the overlay lines for this frame (a few dozen vertices, cheap). */
function drawOverlays(
  g: THREE.Group,
  o: Overlays,
  frame: Frame,
  run: RobotRun,
  at: number | undefined,
) {
  for (const c of g.children) if (c instanceof THREE.Line) c.geometry.dispose();
  g.clear();
  const t = frame.telemetry;
  if (!t) return;
  if (o.rays)
    for (const s of t.sensors)
      if (s.from.some((v, i) => v !== s.to[i]))
        g.add(line([...s.from, ...s.to], s.hit ? rayHit : rayFree));
  if (o.thrust)
    for (const v of t.vectors) {
      // 1 N draws 5 cm.
      const k = 0.05;
      g.add(
        line(
          [...v.at, v.at[0] + v.force[0] * k, v.at[1] + v.force[1] * k, v.at[2] + v.force[2] * k],
          thrustMat,
        ),
      );
    }
  if (o.com) {
    const m = new THREE.Mesh(comGeo, comMat);
    m.position.set(...t.com);
    m.renderOrder = 10;
    g.add(m);
  }
  if (o.trail) {
    const pts = run.log.trail(at ?? Infinity);
    if (pts.length >= 6) g.add(line(pts, trailMat));
  }
}

/** Measures frames per second over 1 s windows. */
function FpsProbe({ onFps }: { onFps(fps: number): void }) {
  // since: 0 until the first frame, which starts the first window.
  const acc = useRef({ frames: 0, since: 0 });
  useFrame(() => {
    const a = acc.current;
    const now = performance.now();
    if (!a.since) a.since = now;
    a.frames++;
    if (now - a.since >= 1000) {
      onFps(Math.round((a.frames * 1000) / (now - a.since)));
      a.frames = 0;
      a.since = now;
    }
  });
  return null;
}
