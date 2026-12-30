import type { Part } from "@iotsprout/circuit";
import * as THREE from "three";
import { PX } from "./view3d";

/*
 * Buttons, knobs and switches in the 3D view while a sketch runs: what a press or a drag on one
 * does, and where its moving piece sits. The values are the ones the 2D canvas sets.
 */

const PRESSED = new Set(["pushbutton", "pushbutton-6mm", "ttp223"]);
const TURNED = new Set(["potentiometer", "slide-potentiometer"]);

/** How the 3D view operates a part type; undefined for parts that need the 2D view or none. */
export const operation = (type: string): "press" | "turn" | "switch" | undefined =>
  PRESSED.has(type)
    ? "press"
    : TURNED.has(type)
      ? "turn"
      : type === "slide-switch"
        ? "switch"
        : undefined;

/** The slider's travel in metres: the element's 30 mm at 96 dpi, drawn at PX a pixel. */
const TRAVEL = ((30 * 96) / 25.4) * PX;
/** How far to drag, in screen pixels, to turn a knob from one end to the other. */
const TURN_PX = 200;
/** How far a pressed button goes down, in metres. */
const PRESS_DEPTH = 0.001;

const valueOf = (part: Part) => Number(part.props.value ?? 0);
const maxOf = (part: Part) =>
  part.type === "slide-potentiometer" ? Number(part.props.max ?? 1023) : 1023;

/**
 * The value of a knob after a drag that began on `part`. A round knob turns up when dragged right
 * or up on the screen; a slider follows the pointer along its track, however it is turned.
 */
export function turnTo(
  part: Part,
  screen: { dx: number; dy: number },
  from: THREE.Vector3,
  to: THREE.Vector3 | undefined,
): number {
  const max = maxOf(part);
  let share = (screen.dx - screen.dy) / TURN_PX;
  if (part.type === "slide-potentiometer") {
    if (!to) return valueOf(part);
    const angle = (part.rotation * Math.PI) / 180;
    share = ((to.x - from.x) * Math.cos(angle) + (to.z - from.z) * Math.sin(angle)) / TRAVEL;
  }
  return Math.round(Math.min(max, Math.max(0, valueOf(part) + share * max)));
}

/** The moving pieces of a part's model, by their names in its .glb file. */
export const MOVING: Record<string, string[]> = {
  pushbutton: ["press"],
  "pushbutton-6mm": ["press"],
  potentiometer: ["knob", "potentiometer_r5"],
  "slide-potentiometer": ["knob"],
  "slide-switch": ["slide-switch_r3"],
};

/** Puts the moving pieces of a placed model where the part's settings say. */
export function poseControls(model: THREE.Object3D, part: Part): void {
  const pieces = (MOVING[part.type] ?? []).flatMap((name) => model.getObjectByName(name) ?? []);
  const share = valueOf(part) / maxOf(part) - 0.5;
  let shaft: THREE.Vector3 | undefined;
  for (const o of pieces) {
    const rest = (o.userData.rest ??= { at: o.position.clone(), turn: o.quaternion.clone() }) as {
      at: THREE.Vector3;
      turn: THREE.Quaternion;
    };
    shaft ??= rest.at;
    o.position.copy(rest.at);
    if (part.type.startsWith("pushbutton")) o.position.y -= part.props.pressed ? PRESS_DEPTH : 0;
    else if (part.type === "slide-potentiometer") o.position.x += share * TRAVEL;
    // The model is drawn at position 0; position 1 is 12 px to the right.
    else if (part.type === "slide-switch") o.position.x += part.props.position ? 12 * PX : 0;
    else {
      // The shaft lies along z; its white mark, at the top half way, goes right as the value rises.
      const turn = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 0, 1),
        -share * 1.5 * Math.PI,
      );
      o.position.sub(shaft).applyQuaternion(turn).add(shaft);
      o.quaternion.copy(rest.turn).premultiply(turn);
    }
  }
}
