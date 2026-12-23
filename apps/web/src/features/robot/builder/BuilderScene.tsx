"use client";
import type { RobotSpec } from "@iotsprout/robot";
import { Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { Canvas, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { robotMeshes } from "../meshes";
import { loadPartModel } from "../partModels";
import { snapPosition, snapsOf } from "./edit";

/**
 * The Robot Builder's 3D view: the robot at rest from the same procedural meshes the sandbox
 * draws, a grid, and the free snap points of the selected part (or, while a catalog part is
 * being dragged, of every part) as spheres to drop onto. Clicking a part selects it.
 */
export default function BuilderScene({
  robot,
  selected,
  dragging,
  onSelect,
  onDropSnap,
  onDropFree,
  onContextLost,
}: {
  robot: RobotSpec;
  selected: string | undefined;
  /** A catalog part is being dragged over the view. */
  dragging: boolean;
  onSelect(part: string | undefined): void;
  onDropSnap(part: string, snap: string): void;
  onDropFree(at: [number, number, number]): void;
  onContextLost(): void;
}) {
  return (
    <Canvas
      data-testid="builder-scene"
      dpr={[1, 2]}
      camera={{ position: [0.32, 0.26, 0.32], fov: 45, near: 0.005, far: 50 }}
      gl={{ toneMapping: THREE.ACESFilmicToneMapping }}
      onPointerMissed={() => onSelect(undefined)}
      onCreated={({ gl }) =>
        gl.domElement.addEventListener("webglcontextlost", onContextLost, { once: true })
      }
    >
      <color attach="background" args={["#1c1917"]} />
      <hemisphereLight args={["#ffffff", "#57534e", 0.6]} />
      <directionalLight position={[1, 2, 1]} intensity={1.4} />
      {/* The same code-built studio as the sandbox, so the part models look the same here. */}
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
      <gridHelper args={[1, 20, "#57534e", "#292524"]} position={[0, -0.06, 0]} />
      <Robot robot={robot} selected={selected} onSelect={onSelect} />
      <Snaps
        robot={robot}
        parts={dragging ? undefined : selected}
        visible={dragging || selected !== undefined}
        onDrop={onDropSnap}
      />
      {dragging && <FreeDrop onDrop={onDropFree} />}
      <OrbitControls makeDefault target={[0, 0, 0]} />
    </Canvas>
  );
}

/** The robot's bodies, one group each, with every primitive tagged by its part for picking. */
function Robot({
  robot,
  selected,
  onSelect,
}: {
  robot: RobotSpec;
  selected: string | undefined;
  onSelect(part: string): void;
}) {
  const group = useRef<THREE.Group>(null);
  const meshes = useMemo(() => robotMeshes(robot, false), [robot]);
  // Part models load after the first draw and replace a part's children; bump to re-tag them.
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    let live = true;
    void Promise.all(robot.bodies.flatMap((b) => b.parts.map((p) => loadPartModel(p.part)))).then(
      () => live && setTimeout(() => live && setLoaded((n) => n + 1), 0),
    );
    return () => {
      live = false;
    };
  }, [robot]);
  useEffect(() => {
    const g = group.current;
    if (!g) return;
    g.clear();
    // robotMeshes draws each part as a child group named by its part id; custom shapes have no part.
    for (const b of robot.bodies) {
      const body = meshes.get(b.id);
      if (!body) continue;
      body.position.set(...b.at);
      for (const child of body.children) {
        if (!(child instanceof THREE.Group)) continue;
        const id = child.name;
        child.traverse((o) => {
          o.userData.part = id;
          const mesh = o as THREE.Mesh;
          if (id === selected && mesh.isMesh) {
            mesh.material = (mesh.material as THREE.Material).clone();
            (mesh.material as THREE.MeshLambertMaterial).emissive?.set("#4ade80");
            (mesh.material as THREE.MeshLambertMaterial).emissiveIntensity = 0.35;
          }
        });
      }
      g.add(body);
    }
  }, [meshes, robot, selected, loaded]);
  return (
    <group
      ref={group}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        const part = e.object.userData.part as string | undefined;
        if (part) {
          e.stopPropagation();
          onSelect(part);
        }
      }}
    />
  );
}

const snapGeo = new THREE.SphereGeometry(0.005, 12, 8);
const snapMat = new THREE.MeshBasicMaterial({ color: "#facc15", depthTest: false });
const snapUsed = new THREE.MeshBasicMaterial({ color: "#78716c", depthTest: false });

/** Snap points to drop a dragged part on: free ones yellow, used ones grey. */
function Snaps({
  robot,
  parts,
  visible,
  onDrop,
}: {
  robot: RobotSpec;
  /** One part's snaps, or every part's when undefined. */
  parts: string | undefined;
  visible: boolean;
  onDrop(part: string, snap: string): void;
}) {
  const points = useMemo(() => {
    const ids = parts ? [parts] : robot.bodies.flatMap((b) => b.parts.map((p) => p.id));
    return ids.flatMap((id) =>
      snapsOf(robot, id).map((s) => ({
        id,
        snap: s.id,
        used: s.used,
        at: snapPosition(robot, id, s.id)!,
      })),
    );
  }, [robot, parts]);
  if (!visible) return null;
  return (
    <>
      {points.map((p) => (
        <mesh
          key={`${p.id}:${p.snap}`}
          geometry={snapGeo}
          material={p.used ? snapUsed : snapMat}
          position={p.at}
          renderOrder={10}
          userData={{ snap: `${p.id}:${p.snap}` }}
          onPointerUp={(e) => {
            e.stopPropagation();
            if (!p.used) onDrop(p.id, p.snap);
          }}
        />
      ))}
    </>
  );
}

/**
 * An invisible plane under the robot: dropping there places the part free, on the root body
 * at the chassis height. It sits below every part so it never hides a snap point.
 */
function FreeDrop({ onDrop }: { onDrop(at: [number, number, number]): void }) {
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, -0.06, 0]}
      onPointerUp={(e) => {
        e.stopPropagation();
        const round = (v: number) => Math.round(v * 200) / 200;
        onDrop([round(e.point.x), 0, round(e.point.z)]);
      }}
    >
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}
