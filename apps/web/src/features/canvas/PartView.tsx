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
    case "pi-pico":
    case "pi-pico-w":
    case "arduino-micro":
    case "arduino-pro-mini":
    case "esp32-s3-devkitc-1":
    case "esp32-c3-devkitm-1":
      return { led: false };
    case "resistor":
      return { value: String(p.resistance ?? 220) };
    case "pushbutton":
    case "pushbutton-6mm":
      return { color: p.color ?? "red", pressed: p.pressed === true };
    case "potentiometer":
      return { value: Number(p.value ?? 0) };
    case "slide-potentiometer":
      return { value: Number(p.value ?? 0), max: Number(p.max ?? 1023) };
    case "slide-switch":
      return { value: Number(p.position ?? 0) };
    case "analog-joystick":
      return { xValue: Number(p.x ?? 0), yValue: Number(p.y ?? 0), pressed: p.pressed === true };
    case "dip-switch-8": {
      const bits = Number(p.bits ?? 0);
      return { values: Array.from({ length: 8 }, (_, i) => (bits >> i) & 1) };
    }
    case "lcd1602-i2c":
    case "lcd2004-i2c":
    case "lcd1602":
    case "lcd2004":
      return {
        pins: p.pins ?? "full",
        characters: blank(part.type.startsWith("lcd2004") ? 80 : 32),
        backlight: false,
        cursor: false,
        blink: false,
      };
    case "7segment":
    case "7segment-cc":
      return { digits: 1, values: new Array(8).fill(0), colonValue: false };
    case "7segment-4":
    case "7segment-4-cc":
      return {
        digits: Number(p.digits ?? 4),
        colon: p.colon !== false,
        values: new Array(8 * Number(p.digits ?? 4)).fill(0),
        colonValue: false,
      };
    case "led-bar-graph":
      return { color: p.color ?? "red", values: new Array(10).fill(0) };
    case "neopixel":
      return { r: 0, g: 0, b: 0 };
    case "neopixel-matrix":
      return { rows: Number(p.rows ?? 8), cols: Number(p.cols ?? 8) };
    case "led-ring":
      return { pixels: Number(p.pixels ?? 16) };
    case "stepper-motor":
      return { size: Number(p.size ?? 23), angle: 0 };
    case "biaxial-stepper":
      return { outerHandAngle: 0, innerHandAngle: 0 };
    case "membrane-keypad":
    case "membrane-keypad-4x3":
      return { columns: p.columns ?? "4", connector: p.connector !== false };
    case "hx711":
      return { type: p.type ?? "50kg" };
    case "flame-sensor":
      return { ledPower: false, ledSignal: false };
    case "gas-sensor":
      return { ledPower: false, ledD0: false };
    case "l298n":
      return {
        ...partDef(part.type).live,
        enaJumper: p.enaJumper !== false,
        enbJumper: p.enbJumper !== false,
      };
    default:
      // Modules IoTSprout draws: their LEDs and shafts go back to rest when a run stops.
      // Analog parts draw their own value (capacitance, supply voltage) from the props.
      return {
        ...partDef(part.type).live,
        ...(partDef(part.type).analog && { analogProps: p }),
      };
  }
}

const blank = (n: number) => new Uint8Array(n).fill(0x20);

/**
 * Applies one property to an element. Device views carry pixel buffers that the elements take
 * through methods, not properties: NeoPixel strips (`pixels` as a list), the OLED and e-paper
 * (`pixels` as one byte per pixel, coloured by the element's `ink` when it has one) and the TFT (`rgba`, drawn on its canvas).
 */
function apply(el: HTMLElement & Record<string, unknown>, key: string, value: unknown) {
  if (key === "pixels" && Array.isArray(value)) {
    const set = el.setPixel as ((...a: unknown[]) => void) | undefined;
    if (!set) return;
    const cols = Number(el.cols ?? 0);
    value.forEach((rgb, i) =>
      cols ? set.call(el, Math.floor(i / cols), i % cols, rgb) : set.call(el, i, rgb),
    );
    return;
  }
  if (key === "pixels" && value instanceof Uint8Array && el.imageData instanceof ImageData) {
    const data = el.imageData.data;
    // E-paper pixels are colour codes (0 black, 1 white, 2+ inks), LED matrix pixels brightness
    // levels (MATRIX_INK); others are on/off.
    const ink = el.ink as readonly (readonly number[])[] | undefined;
    for (let i = 0; i < value.length; i++) {
      const rgb = ink?.[value[i]!];
      if (rgb) data.set([rgb[0]!, rgb[1]!, rgb[2]!, 255], i * 4);
      else {
        const v = value[i] ? 255 : 0;
        data.set([v, v, v, 255], i * 4);
      }
    }
    (el.redraw as () => void)?.call(el);
    return;
  }
  if (key === "rgba" && value instanceof Uint8ClampedArray) {
    const canvas = el.canvas as HTMLCanvasElement | null | undefined;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const image = ctx.createImageData(canvas.width, canvas.height);
    image.data.set(value.subarray(0, image.data.length));
    ctx.putImageData(image, 0, 0);
    return;
  }
  if (el[key] !== value) el[key] = value;
}

export interface PartInput {
  /** Push button pressed or released on the canvas. */
  press?(pressed: boolean): void;
  /** Knob or switch moved; value in the element's own units. */
  input?(value: number): void;
  /** Any other element event (keypad keys, remote buttons, dial, encoder turns). */
  event?(name: string, detail: unknown): void;
}

/** Element events forwarded to PartInput.event besides press/release and input. */
const EVENTS = ["rotate-cw", "rotate-ccw", "dial", "switch-change"];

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
    const el = ref.current as (HTMLElement & Record<string, unknown>) | null;
    if (!el) return;
    for (const [k, v] of Object.entries(props)) apply(el, k, v);
  });

  const input = useRef(onInput);
  useEffect(() => {
    input.current = onInput;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const detail = (e: Event) => (e as CustomEvent).detail;
    const down = (e: Event) => {
      input.current?.press?.(true);
      input.current?.event?.("button-press", detail(e));
    };
    const up = (e: Event) => {
      input.current?.press?.(false);
      input.current?.event?.("button-release", detail(e));
    };
    const change = (e: Event) => {
      const value = detail(e);
      if (typeof value === "number") input.current?.input?.(value);
      input.current?.event?.("input", el);
    };
    const other = (e: Event) => input.current?.event?.(e.type, detail(e));
    el.addEventListener("button-press", down);
    el.addEventListener("button-release", up);
    el.addEventListener("input", change);
    for (const name of EVENTS) el.addEventListener(name, other);
    return () => {
      el.removeEventListener("button-press", down);
      el.removeEventListener("button-release", up);
      el.removeEventListener("input", change);
      for (const name of EVENTS) el.removeEventListener(name, other);
    };
  }, []);

  // A web component tag; typed as a plain element for JSX.
  const Tag = def.element as "div";
  // lineHeight 0: an element whose drawing is an inline <svg> (wokwi-resistor) would otherwise
  // sit on the text baseline, below its own pin positions.
  return (
    <Tag
      ref={ref as React.RefObject<HTMLDivElement>}
      data-part-element={part.id}
      style={{ display: "block", width: def.width, height: def.height, lineHeight: 0 }}
    />
  );
}

/** Sends a one-off input to a running device model (sim-core `ModelInstance.input`). */
export type SendInput = (part: string, name: string, value: string | number | boolean) => void;

/**
 * How a running sketch's inputs are operated on the canvas. Buttons, knobs, switches and
 * keypads change part props (the resolver and the device models read them); remote keys, dial
 * digits and encoder turns are one-off events sent straight to the part's device model.
 */
export function partInputs(
  store: CanvasStore,
  send: SendInput = () => {},
): (part: Part) => PartInput | undefined {
  return (part) => {
    const s = store.getState();
    const live = (key: string, value: string | number | boolean) =>
      s.setProp(part.id, key, value, { history: false });
    const prop = (key: string) =>
      store.getState().project.parts.find((p) => p.id === part.id)?.props[key];
    switch (part.type) {
      case "pushbutton":
      case "pushbutton-6mm":
        return { press: (pressed) => live("pressed", pressed) };
      case "potentiometer":
      case "slide-potentiometer":
        return { input: (v) => s.setProp(part.id, "value", v) };
      case "slide-switch":
        return { input: (v) => s.setProp(part.id, "position", v) };
      case "analog-joystick":
        return {
          press: (pressed) => live("pressed", pressed),
          event: (name, el) => {
            if (name !== "input" || !(el instanceof HTMLElement)) return;
            const j = el as HTMLElement & { xValue?: number; yValue?: number };
            live("x", Number(j.xValue ?? 0));
            live("y", Number(j.yValue ?? 0));
          },
        };
      case "dip-switch-8":
        return {
          event: (name, index) => {
            if (name !== "switch-change" || typeof index !== "number") return;
            s.setProp(part.id, "bits", Number(prop("bits") ?? 0) ^ (1 << index));
          },
        };
      case "membrane-keypad":
      case "membrane-keypad-4x3":
        return {
          event: (name, detail) => {
            const key = (detail as { key?: unknown } | undefined)?.key;
            if (typeof key !== "string") return;
            const held = String(prop("pressed") ?? "");
            if (name === "button-press" && !held.includes(key)) live("pressed", held + key);
            if (name === "button-release") live("pressed", held.replace(key, ""));
          },
        };
      case "ir-remote":
        return {
          event: (name, detail) => {
            const code = (detail as { irCode?: unknown } | undefined)?.irCode;
            if (name === "button-press" && typeof code === "number") send(part.id, "press", code);
            if (name === "button-release") send(part.id, "press", -1);
          },
        };
      case "rotary-encoder":
        return {
          press: (pressed) => live("pressed", pressed),
          event: (name) => {
            if (name === "rotate-cw") send(part.id, "turn", 1);
            if (name === "rotate-ccw") send(part.id, "turn", -1);
          },
        };
      case "ttp223":
        return { press: (pressed) => send(part.id, "touched", pressed) };
      case "rotary-dialer":
        return {
          event: (name, detail) => {
            const digit = (detail as { digit?: unknown } | undefined)?.digit;
            if (name === "dial" && typeof digit === "number") send(part.id, "dial", digit);
          },
        };
      default:
        return undefined;
    }
  };
}
