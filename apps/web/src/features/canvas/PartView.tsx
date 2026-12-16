"use client";
import { partDef, type Part } from "@iotsprout/circuit";
import { useEffect, useRef } from "react";
import type { CanvasStore } from "./store";

/**
 * Element properties that show a part's saved settings, with live outputs off. Live state is
 * merged on top; listing the off values here resets the drawing when a run stops.
 */
export function elementProps(part: Part): Record<string, unknown> {
  const p = part.props;
  switch (part.type) {
    case "led":
      return { color: p.color ?? "red", value: false };
    case "rgb-led":
      return { ledRed: 0, ledGreen: 0, ledBlue: 0 };
    case "buzzer":
      return { hasSignal: false };
    case "arduino-uno":
    case "arduino-leonardo":
    case "arduino-nano":
    case "arduino-mega":
      return { led13: false };
    case "franzininho":
    case "esp32-devkit-v1":
      return { led1: false };
    case "nano-rp2040-connect":
      return { ledBuiltIn: false };
    case "resistor":
      return { value: String(p.resistance ?? 220) };
    case "pushbutton":
      return { color: p.color ?? "red", pressed: p.pressed === true };
    case "potentiometer":
      return { value: Number(p.value ?? 0) };
    case "slide-switch":
      return { value: Number(p.position ?? 0) };
    default:
      return {};
  }
}

export interface PartInput {
  /** Push button pressed or released on the canvas. */
  press?(pressed: boolean): void;
  /** Knob or switch moved; value in the element's own units. */
  input?(value: number): void;
}

/**
 * Draws one part with its @wokwi/elements web component, at the part's own size so the pin
 * positions in packages/circuit line up with the drawing.
 */
export function PartView({
  part,
  live,
  onInput,
}: {
  part: Part;
  live?: Record<string, unknown>;
  onInput?: PartInput;
}) {
  const def = partDef(part.type);
  const ref = useRef<HTMLElement>(null);
  const props = { ...elementProps(part), ...live };

  // React sets known properties on custom elements; assigning them directly also covers
  // values React would otherwise write as string attributes.
  useEffect(() => {
    const el = ref.current as unknown as Record<string, unknown> | null;
    if (!el) return;
    for (const [k, v] of Object.entries(props)) if (el[k] !== v) el[k] = v;
  });

  const input = useRef(onInput);
  useEffect(() => {
    input.current = onInput;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const down = () => input.current?.press?.(true);
    const up = () => input.current?.press?.(false);
    const change = (e: Event) => {
      const value = (e as CustomEvent<number>).detail;
      if (typeof value === "number") input.current?.input?.(value);
    };
    el.addEventListener("button-press", down);
    el.addEventListener("button-release", up);
    el.addEventListener("input", change);
    return () => {
      el.removeEventListener("button-press", down);
      el.removeEventListener("button-release", up);
      el.removeEventListener("input", change);
    };
  }, []);

  // A web component tag; typed as a plain element for JSX.
  const Tag = def.element as "div";
  return (
    <Tag
      ref={ref as React.RefObject<HTMLDivElement>}
      data-part-element={part.id}
      style={{ display: "block", width: def.width, height: def.height }}
    />
  );
}

/** How a running sketch's inputs are operated on the canvas: buttons press, knobs and switches turn. */
export function partInputs(store: CanvasStore): (part: Part) => PartInput | undefined {
  return (part) => {
    const s = store.getState();
    if (part.type === "pushbutton")
      return { press: (pressed) => s.setProp(part.id, "pressed", pressed, { history: false }) };
    if (part.type === "potentiometer") return { input: (v) => s.setProp(part.id, "value", v) };
    if (part.type === "slide-switch") return { input: (v) => s.setProp(part.id, "position", v) };
    return undefined;
  };
}
