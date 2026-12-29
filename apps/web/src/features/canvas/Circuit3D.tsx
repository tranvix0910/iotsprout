"use client";
import {
  BAND_HEX,
  meterText,
  partDef,
  pinPoint,
  resistorBands,
  type Part,
  type Project,
  type Wire,
} from "@iotsprout/circuit";
import { ContactShadows, Environment, Lightformer, Line, OrbitControls } from "@react-three/drei";
import { Canvas, useThree, type RootState } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { OrbitControls as Controls } from "three/examples/jsm/controls/OrbitControls.js";
import { useStore } from "zustand";
import { PART_MIME } from "./Canvas";
import { wireColor } from "./colors";
import { snap, type Point } from "./geometry";
import { editSelection, isTyping, useUndoKeys } from "./keys";
import { operation, poseControls, turnTo } from "./operate3d";
import type { PartInput } from "./PartView";
import type { CanvasStore } from "./store";
import { softwareGL } from "../robot/webgl";
import {
  boundsOf,
  cameraPosition,
  dragTo,
  FOV,
  nearestPin,
  partOnDesk,
  pins3D,
  PX,
  turnArrow,
  type Pin3D,
} from "./view3d";

/*
 * The circuit in 3D (the Circuit tab's 3D view). Every part is its Blender model
 * (tools/blender/circuit.py, one /models/circuit/<type>.glb each) placed where it sits on the 2D
 * canvas, at 1 canvas px = 0.25 mm, so the layout, rotations and wires match the 2D view. Wires
 * arc between their pins through their bend points. While the sketch runs, LEDs and segments
 * light from the same live values the 2D canvas draws, servo horns turn and meters show their
 * readings.
 *
 * Editing goes through the same store as the 2D canvas. Pointer events are caught before the
 * camera controls see them: a press on a pin, a part or a wire is ours, any other turns the view.
 */

let lightMode: boolean | undefined;
/** Without a graphics card, shadows and reflections make every frame several times slower. */
const isLight = () => (lightMode ??= softwareGL());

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
          if (!(o instanceof THREE.Mesh)) return;
          o.castShadow = o.receiveShadow = true;
          // Metal shows only what it reflects: black without the environment.
          if (isLight()) (o.material as THREE.MeshStandardMaterial).metalness = 0;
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
      own.userData.own = true;
      o.material = own;
    }
  });
  return copy;
}

/** Paints a resistor's three value bands for its resistance (the fourth is the 5 % gold one). */
function paintBands(copy: THREE.Object3D, ohms: number) {
  resistorBands(ohms)
    .slice(0, 3)
    .forEach((color, i) => {
      const band = copy.getObjectByName(`band${i}`);
      if (!(band instanceof THREE.Mesh)) return;
      const own = (band.material as THREE.MeshStandardMaterial).clone();
      own.color.set(BAND_HEX[color] ?? color);
      own.userData.own = true;
      band.material = own;
    });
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

/** What a part's screen shows in 3D, for models with a "readout" panel. */
function readoutOf(part: Part, live: Record<string, unknown> | undefined): string {
  const meter = partDef(part.type).analog?.meter;
  if (meter) return meterText(live?.reading, meter);
  return `${Number(part.props.voltage ?? 5).toFixed(2)} V`;
}

/** Lays a panel to write on over the model's "readout" mesh, if it has one. */
function addReadout(model: THREE.Object3D, dark: boolean): ((text: string) => void) | undefined {
  const at = model.getObjectByName("readout");
  if (!at) return undefined;
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(at);
  const size = box.getSize(new THREE.Vector3());
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = Math.round((512 * size.z) / size.x);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(size.x, size.z),
    new THREE.MeshBasicMaterial({ map, toneMapped: false }),
  );
  panel.rotation.x = -Math.PI / 2;
  box.getCenter(panel.position).setY(box.max.y + 0.00005);
  model.add(panel);
  let shown: string | undefined;
  return (text) => {
    const ctx = canvas.getContext("2d");
    if (!ctx || text === shown) return;
    shown = text;
    ctx.fillStyle = dark ? "#0d1f15" : "#b9c8a6";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = dark ? "#5df08a" : "#1b2316";
    ctx.font = `600 ${Math.round(canvas.height * 0.52)}px ui-monospace, Menlo, Consolas, monospace`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(text, canvas.width - 26, canvas.height * 0.54, canvas.width - 52);
    map.needsUpdate = true;
  };
}

/** Frees what addReadout() and instance() made for one placed part; the model itself is shared. */
function disposeCopy(copy: THREE.Object3D) {
  copy.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
    if (m instanceof THREE.MeshBasicMaterial) {
      m.map?.dispose();
      o.geometry.dispose();
      m.dispose();
    } else if (m.userData.own) m.dispose();
  });
}

function PartModel({ part, live }: { part: Part; live: Record<string, unknown> | undefined }) {
  const group = useRef<THREE.Group>(null);
  // The scene is drawn only when React changes it, so changes made by hand ask for a new frame.
  const invalidate = useThree((s) => s.invalidate);
  const def = partDef(part.type);
  const t = partTransform(part, def.width, def.height);
  const write = useRef<((text: string) => void) | undefined>(undefined);
  const readout = readoutOf(part, live);
  const latest = useRef(readout);
  useEffect(() => {
    latest.current = readout;
    write.current?.(readout);
    invalidate();
  }, [readout, invalidate]);
  // Buttons, knobs and switches: again once the model has loaded.
  const placed = useRef(part);
  useEffect(() => {
    placed.current = part;
    if (group.current) poseControls(group.current, part);
    invalidate();
  }, [part, invalidate]);
  useEffect(() => {
    let copy: THREE.Object3D | undefined;
    let live_ = true;
    void circuitModel(part.type).then((m) => {
      const g = group.current;
      if (!m || !g || !live_) return;
      g.clear();
      const color = part.type === "led" ? LED_COLORS[String(part.props.color ?? "red")] : undefined;
      copy = instance(m, color);
      if (part.type === "resistor") paintBands(copy, Number(part.props.resistance ?? 220));
      write.current = addReadout(copy, !def.analog?.meter);
      write.current?.(latest.current);
      poseControls(copy, placed.current);
      // Models have their top-left corner at the origin; centre them so rotation is about the middle.
      copy.position.set(-t.w / 2, 0, -t.d / 2);
      g.add(copy);
      invalidate();
    });
    return () => {
      live_ = false;
      write.current = undefined;
      if (copy) disposeCopy(copy);
    };
  }, [part.type, part.props.color, part.props.resistance, def, t.w, t.d, invalidate]);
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
    invalidate();
  }, [live, part.type, invalidate]);
  return (
    <group
      ref={group}
      userData={{ part: part.id }}
      position={[t.cx, 0, t.cz]}
      rotation={[0, t.angle, 0]}
    />
  );
}

function Wires({ project, selected }: { project: Project; selected: string | undefined }) {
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
      const tube = (radius: number) =>
        new THREE.TubeGeometry(curve, Math.max(24, w.points.length * 12), radius, 8, false);
      return [{ id: w.id, geo: tube(0.00045), grip: tube(0.0012), color: wireColor(w.color) }];
    });
  }, [project]);
  useEffect(
    () => () =>
      meshes.forEach((m) => {
        m.geo.dispose();
        m.grip.dispose();
      }),
    [meshes],
  );
  return (
    <>
      {meshes.map((m) => (
        <group key={m.id} userData={{ wire: m.id }}>
          <mesh geometry={m.geo} castShadow>
            <meshStandardMaterial color={m.color} roughness={0.45} />
          </mesh>
          {/* Wider than the wire, so it is easy to click; seen only around the selected wire. */}
          <mesh geometry={m.grip}>
            <meshBasicMaterial
              color="#fbbf24"
              transparent
              opacity={m.id === selected ? 0.45 : 0}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}
    </>
  );
}

/** The top of a model above its first pin: a socket's opening, or a breadboard's surface. */
function contactTop(type: string, model: THREE.Object3D): number {
  const pin = partDef(type).pins[0];
  if (!pin) return 0;
  const down = new THREE.Raycaster(
    new THREE.Vector3(pin.x * PX, 0.2, pin.y * PX),
    new THREE.Vector3(0, -1, 0),
  );
  return down.intersectObject(model, true)[0]?.point.y ?? 0;
}

/** How high a part's contacts are: on top of a board's sockets and a breadboard, else the desk. */
const contactHeight = (type: string, tops: Record<string, number>) =>
  partDef(type).board || partDef(type).strips ? (tops[type] ?? 0) : 0.0008;

/** The outline of a part's place on the desk. */
function Outline({ part, color }: { part: Part; color: string }) {
  const def = partDef(part.type);
  const t = partTransform(part, def.width, def.height);
  const [x, z] = [t.w / 2 + 0.001, t.d / 2 + 0.001];
  return (
    <Line
      position={[t.cx, 0.0004, t.cz]}
      rotation={[0, t.angle, 0]}
      points={[
        [-x, 0, -z],
        [x, 0, -z],
        [x, 0, z],
        [-x, 0, z],
        [-x, 0, -z],
      ]}
      color={color}
      lineWidth={2}
    />
  );
}

/** Dots on pins: always the same size on screen, and drawn over the parts that hide them. */
function PinDots({ pins, color, size }: { pins: Pin3D[]; color: string; size: number }) {
  const geometry = useMemo(
    () => new THREE.BufferGeometry().setFromPoints(pins.map((p) => p.at)),
    [pins],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <points geometry={geometry} renderOrder={10} frustumCulled={false}>
      <pointsMaterial
        color={color}
        size={size}
        sizeAttenuation={false}
        depthTest={false}
        transparent
      />
    </points>
  );
}

type Gesture = {
  pointer: number;
  /** Where the press was, in view pixels; it becomes a drag after CLICK_SLOP. */
  from: Point;
  moved: boolean;
  pin?: Pin3D;
  /** The part under the pointer: its place, and the point that was grabbed. */
  part?: { id: string; at: Point; grab: THREE.Vector3 };
  /** The button, knob or switch being operated, as it was at the press. */
  operate?: { part: Part; input: PartInput; grab: THREE.Vector3 };
};

const CLICK_SLOP = 5;
const samePin = (a: Pin3D | undefined, b: Pin3D | undefined) =>
  a?.ref.part === b?.ref.part && a?.ref.pin === b?.ref.pin;

export default function Circuit3D({
  store,
  running = false,
  live,
  onPartInput,
}: {
  store: CanvasStore;
  running?: boolean;
  live: Record<string, Record<string, unknown>> | undefined;
  onPartInput?: (part: Part) => PartInput | undefined;
}) {
  const project = useStore(store, (s) => s.project);
  const selection = useStore(store, (s) => s.selection);
  const bounds = useMemo(() => boundsOf(project.parts), [project.parts]);
  // The camera frames the parts once: following them would move the view during a drag.
  const [home] = useState(bounds);
  const [light] = useState(isLight);

  const box = useRef<HTMLDivElement>(null);
  const three = useRef<RootState>(undefined);
  const things = useRef<THREE.Group>(null);
  const gesture = useRef<Gesture | undefined>(undefined);
  const [pending, setPending] = useState<Pin3D>();
  const [hoverPin, setHoverPin] = useState<Pin3D>();
  const [hoverPart, setHoverPart] = useState<string>();
  const [cursor, setCursor] = useState<THREE.Vector3>();

  // The height of every board's and breadboard's top, once its model has loaded.
  const [tops, setTops] = useState<Record<string, number>>({});
  const tall = [...new Set(project.parts.map((p) => p.type))]
    .filter((type) => partDef(type).board || partDef(type).strips)
    .join();
  useEffect(() => {
    let on = true;
    for (const type of tall.split(",").filter(Boolean))
      void circuitModel(type).then((m) => {
        if (m && on) setTops((t) => ({ ...t, [type]: contactTop(type, m) }));
      });
    return () => {
      on = false;
    };
  }, [tall]);
  const pins = useMemo(
    () => pins3D(project.parts, (type) => contactHeight(type, tops)),
    [project.parts, tops],
  );
  const pinOfRef = (ref: Pin3D | undefined) => pins.find((p) => samePin(p, ref));
  const start = pinOfRef(pending);
  const over = pinOfRef(hoverPin);
  // The knob in use: its value shows in the hint, as its mark is hard to see from behind.
  const knob =
    running && selection?.kind === "part"
      ? project.parts.find((p) => p.id === selection.id && operation(p.type) === "turn")
      : undefined;

  useUndoKeys(store);

  const frame = (b: ReturnType<typeof boundsOf>) => {
    const state = three.current?.get();
    const controls = state?.controls as Controls | null | undefined;
    if (!state || !controls) return;
    state.camera.position.set(...cameraPosition(b, state.size.width / state.size.height));
    controls.target.set(b.cx, 0, b.cz);
    controls.update();
  };
  // Another project was opened: it starts with an empty history and its own wires.
  useEffect(
    () =>
      store.subscribe((s, before) => {
        if (s.project.wires === before.project.wires || s.past.length || s.future.length) return;
        setPending(undefined);
        frame(boundsOf(s.project.parts));
      }),
    [store],
  );

  const local = (e: { clientX: number; clientY: number }): Point => {
    const r = box.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const rayAt = ([sx, sy]: Point) => {
    const { camera, size } = three.current!.get();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2((sx / size.width) * 2 - 1, 1 - (sy / size.height) * 2),
      camera,
    );
    return ray;
  };
  /** The point under the pointer on a level plane; undefined above the horizon. */
  const onPlane = (p: Point, height = 0) =>
    rayAt(p).ray.intersectPlane(
      new THREE.Plane(new THREE.Vector3(0, 1, 0), -height),
      new THREE.Vector3(),
    ) ?? undefined;
  /** The part, if pressing it operates it: while the sketch runs, as on the 2D canvas. */
  const operable = (id: string | undefined) =>
    running && id
      ? store.getState().project.parts.find((p) => p.id === id && operation(p.type))
      : undefined;

  const thingAt = (p: Point): { part?: string; wire?: string; at: THREE.Vector3 } | undefined => {
    const hits = things.current ? rayAt(p).intersectObject(things.current, true) : [];
    const found = hits.flatMap((hit) => {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.part && !o.userData.wire) o = o.parent;
      return o ? [{ part: o.userData.part, wire: o.userData.wire, at: hit.point }] : [];
    });
    // A wire in front of a button or a knob does not keep it from being used.
    const first = found.find((t) => t.part) ?? found[0];
    if (first) return operable(first.part) ? first : found[0];
    const at = onPlane(p);
    const part = at && partOnDesk(store.getState().project.parts, at);
    return part && { part: part.id, at };
  };

  /** What is under the pointer. A pin catches from further away beside a part than on its body. */
  const find = (p: Point, touch: boolean) => {
    const { camera, size } = three.current!.get();
    const thing = thingAt(p);
    const reach = (touch ? 18 : 9) * (thing?.part ? 0.6 : 1);
    return { thing, pin: nearestPin(pins, camera, size.width, size.height, p, reach) };
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!three.current || !(e.target instanceof HTMLCanvasElement)) return;
    box.current!.focus({ preventScroll: true });
    if (gesture.current) {
      // A second finger while the first one holds a part.
      if (gesture.current.pin || gesture.current.part || gesture.current.operate)
        e.stopPropagation();
      else gesture.current.moved = true;
      return;
    }
    const from = local(e);
    // Other buttons only turn or move the view, so they never count as a click.
    const g: Gesture = { pointer: e.pointerId, from, moved: e.button !== 0 };
    gesture.current = g;
    if (e.button !== 0) return;
    const { pin, thing } = find(from, e.pointerType === "touch");
    const control = pending ? undefined : operable(thing?.part);
    const input = control && onPartInput?.(control);
    if (control && input) {
      g.operate = { part: control, input, grab: thing!.at };
      e.stopPropagation();
      box.current!.setPointerCapture(e.pointerId);
      store.getState().select({ kind: "part", id: control.id });
      if (operation(control.type) === "press") input.press?.(true);
      return;
    }
    g.pin = pin;
    const id = thing?.part ?? (thing?.wire ? undefined : g.pin?.ref.part);
    const part = id && store.getState().project.parts.find((p) => p.id === id);
    if (part) g.part = { id: part.id, at: [part.x, part.y], grab: thing?.at ?? g.pin!.at.clone() };
    if (!g.pin && thing?.wire) store.getState().select({ kind: "wire", id: thing.wire });
    if (!g.pin && !thing) return; // the camera's
    if (!g.pin && !g.part) g.moved = true; // a wire: selected, and that is all
    e.stopPropagation();
    box.current!.setPointerCapture(e.pointerId);
    if (!g.pin && part) store.getState().select({ kind: "part", id: part.id });
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!three.current) return;
    const p = local(e);
    const g = gesture.current;
    if (g && g.pointer === e.pointerId) {
      if (g.operate) {
        const { part, input, grab } = g.operate;
        const by = { dx: p[0] - g.from[0], dy: p[1] - g.from[1] };
        if (operation(part.type) === "turn")
          input.input?.(turnTo(part, by, grab, onPlane(p, grab.y)));
        return;
      }
      if (!g.moved && Math.hypot(p[0] - g.from[0], p[1] - g.from[1]) > CLICK_SLOP) {
        g.moved = true;
        setHoverPin(undefined);
        if (g.part) store.getState().select({ kind: "part", id: g.part.id });
      }
      if (g.moved && g.part) {
        const to = onPlane(p, g.part.grab.y);
        if (to)
          store
            .getState()
            .movePart(
              g.part.id,
              ...dragTo(g.part.at, g.part.grab, to),
              `3d:${e.pointerId}:${g.from}`,
            );
      }
      return;
    }
    if (g || e.pointerType === "touch") return;
    const found = find(p, false);
    const thing = found.thing;
    const control = pending ? undefined : operable(thing?.part);
    const pin = control ? undefined : found.pin;
    setHoverPin((old) => (samePin(old, pin) ? old : pin));
    setHoverPart(pin?.ref.part ?? thing?.part);
    box.current!.style.cursor = pin
      ? "crosshair"
      : thing
        ? thing.part && !control
          ? "move"
          : "pointer"
        : "";
    if (pending) setCursor(pin?.at ?? onPlane(p));
  };

  const onPointerUp = (e: PointerEvent) => {
    const g = gesture.current;
    if (!g || g.pointer !== e.pointerId) return;
    gesture.current = undefined;
    if (g.operate) {
      const { part, input } = g.operate;
      if (operation(part.type) === "press") input.press?.(false);
      else if (operation(part.type) === "switch" && e.type !== "pointercancel")
        input.input?.(part.props.position ? 0 : 1);
      return;
    }
    if (g.moved || e.type === "pointercancel") return;
    if (g.pin) {
      if (pending) {
        store.getState().addWire(pending.ref, g.pin.ref);
        setPending(undefined);
      } else setPending(g.pin);
      setCursor(undefined);
    } else if (pending)
      setPending(undefined); // a phone has no Escape key
    else if (!g.part) store.getState().select(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    const controls = three.current?.get().controls as Controls | null | undefined;
    if (e.key === "Escape") {
      if (pending) setPending(undefined);
      else store.getState().select(null);
    } else if (e.key === "0") frame(bounds);
    else if (!editSelection(store, e, (d) => turnArrow(d, controls?.getAzimuthalAngle() ?? 0)))
      return;
    e.preventDefault();
  };

  const onDrop = (e: React.DragEvent) => {
    const type = e.dataTransfer.getData(PART_MIME);
    const at = type && three.current ? onPlane(local(e)) : undefined;
    if (!at) return;
    e.preventDefault();
    const def = partDef(type);
    store
      .getState()
      .addPart(type, snap(at.x / PX - def.width / 2), snap(at.z / PX - def.height / 2));
    box.current!.focus({ preventScroll: true });
  };

  const selectedPart =
    selection?.kind === "part" ? project.parts.find((p) => p.id === selection.id) : undefined;
  const hovered = project.parts.find((p) => p.id === hoverPart);
  // Dots on the pins that matter now: every part's while a wire is drawn (a breadboard's holes
  // are easy to see and too many to mark), else those of the part under the pointer.
  const dots = useMemo(
    () =>
      pins.filter(({ ref }) => {
        const part = project.parts.find((p) => p.id === ref.part)!;
        if (partDef(part.type).strips) return false;
        return pending ? true : ref.part === hoverPart || ref.part === selectedPart?.id;
      }),
    [pins, project.parts, pending, hoverPart, selectedPart?.id],
  );
  const step5cm = (m: number) => Math.round(m * 20) / 20;
  const shade = [step5cm(bounds.cx), step5cm(bounds.cz), step5cm(bounds.size * 2 + 0.2)] as const;
  const preview = start && (over?.at ?? cursor);

  return (
    <div className="relative h-full w-full">
      <div
        ref={box}
        data-testid="circuit-3d"
        tabIndex={0}
        role="application"
        aria-label="Circuit in 3D"
        aria-describedby="circuit-3d-help"
        className="h-full w-full touch-none outline-none select-none focus-visible:ring-2 focus-visible:ring-sprout focus-visible:ring-inset"
        onKeyDown={onKeyDown}
        onPointerDownCapture={onPointerDown}
        onPointerMoveCapture={onPointerMove}
        onPointerUpCapture={onPointerUp}
        onPointerCancelCapture={onPointerUp}
        onPointerLeave={() => {
          setHoverPin(undefined);
          setHoverPart(undefined);
        }}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(PART_MIME)) e.preventDefault();
        }}
        onDrop={onDrop}
      >
        <Canvas
          frameloop="demand"
          shadows={!light}
          dpr={light ? 1 : [1, 2]}
          gl={{ antialias: !light, toneMapping: THREE.ACESFilmicToneMapping }}
          camera={{ fov: FOV, near: 0.002, far: 20 }}
          onCreated={(state) => {
            three.current = state;
            const { width, height } = state.size;
            state.camera.position.set(...cameraPosition(home, width / height));
          }}
        >
          <color attach="background" args={["#1c1917"]} />
          <hemisphereLight args={["#ffffff", "#57534e", light ? 1.6 : 0.5]} />
          <directionalLight
            position={[bounds.cx + 0.3, 0.6, bounds.cz + 0.2]}
            intensity={1.3}
            castShadow={!light}
            shadow-mapSize={[2048, 2048]}
            shadow-bias={-0.0002}
            shadow-camera-left={-bounds.size}
            shadow-camera-right={bounds.size}
            shadow-camera-top={bounds.size}
            shadow-camera-bottom={-bounds.size}
          />
          {!light && (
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
          )}
          {/* The desk: a dark mat under the circuit. */}
          <mesh rotation-x={-Math.PI / 2} position={[bounds.cx, -0.0006, bounds.cz]} receiveShadow>
            <planeGeometry args={[bounds.size * 3 + 0.2, bounds.size * 3 + 0.2]} />
            <meshStandardMaterial color="#26302b" roughness={0.9} />
          </mesh>
          {/* Its camera keeps the size it was made with, so a new area needs a new one. The area
              changes in 5 cm steps: not for every step of a drag. */}
          {!light && (
            <ContactShadows
              key={shade.join()}
              position={[shade[0], -0.0004, shade[1]]}
              scale={shade[2]}
              blur={2.5}
              opacity={0.5}
              far={0.05}
            />
          )}
          <group ref={things}>
            {project.parts.map((p) => (
              <PartModel key={p.id} part={p} live={live?.[p.id]} />
            ))}
            <Wires
              project={project}
              selected={selection?.kind === "wire" ? selection.id : undefined}
            />
          </group>
          {hovered && hovered !== selectedPart && <Outline part={hovered} color="#a8a29e" />}
          {selectedPart && <Outline part={selectedPart} color="#fbbf24" />}
          <PinDots pins={dots} color="#fde68a" size={5} />
          {over && <PinDots pins={[over]} color="#fbbf24" size={13} />}
          {start && <PinDots pins={[start]} color="#fbbf24" size={13} />}
          {preview && (
            <Line
              points={new THREE.CatmullRomCurve3([
                start.at,
                start.at
                  .clone()
                  .lerp(preview, 0.5)
                  .setY(Math.max(start.at.y, preview.y) + 0.008),
                preview,
              ]).getPoints(24)}
              color="#fde68a"
              lineWidth={2}
              dashed
              dashSize={0.002}
              gapSize={0.0015}
            />
          )}
          <OrbitControls
            makeDefault
            target={[home.cx, 0, home.cz]}
            maxPolarAngle={Math.PI / 2.05}
          />
        </Canvas>
      </div>
      <button
        type="button"
        onClick={() => frame(bounds)}
        className="absolute right-3 bottom-3 rounded-md bg-stone-900/90 px-3 py-1.5 text-sm text-stone-100 hover:bg-stone-700 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
      >
        Reset view
      </button>
      <p
        data-testid="circuit-3d-hint"
        className="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-9rem)] rounded-md bg-stone-900/90 px-3 py-1 text-xs text-stone-300"
      >
        {over && (
          <span className="mr-2 font-mono text-signal">
            {over.ref.part} {over.ref.pin}
          </span>
        )}
        {knob && (
          <span className="mr-2 font-mono text-signal">
            {knob.id} {Number(knob.props.value ?? 0)}
          </span>
        )}
        {pending
          ? "Click another pin to finish the wire, or anywhere else to cancel."
          : running && project.parts.some((p) => operation(p.type))
            ? "Press a button, or drag a knob to turn it."
            : "Drag a part to move it. Click two pins to wire them."}
      </p>
      <p id="circuit-3d-help" className="sr-only">
        With a part selected, arrow keys move it, R rotates it and Delete removes it. Ctrl or Cmd
        with Z undoes. The 2D view has every part, pin and wire in keyboard order, and its buttons
        and knobs work from the keyboard while the sketch runs.
      </p>
    </div>
  );
}
