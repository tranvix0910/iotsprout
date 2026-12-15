"use client";
import { partDef } from "@iotsprout/circuit";
import { useId } from "react";
import { useStore } from "zustand";
import { WIRE_COLORS } from "./colors";
import type { CanvasStore } from "./store";

export const LED_COLORS = ["red", "green", "blue", "yellow", "orange", "white", "purple"];
export const BUTTON_COLORS = ["red", "green", "blue", "yellow", "black", "white"];
/** Common E12 values a beginner kit has. */
export const RESISTOR_VALUES = [100, 220, 330, 470, 1000, 2200, 4700, 10000, 47000, 100000];

const ohms = (v: number) => (v >= 1000 ? `${v / 1000} kΩ` : `${v} Ω`);

/** Edits the selected part's props or wire's colour. Every change is saved in the project. */
export function PropertiesPanel({ store }: { store: CanvasStore }) {
  const selection = useStore(store, (s) => s.selection);
  const project = useStore(store, (s) => s.project);
  const id = useId();

  if (!selection)
    return <p className="text-sm text-stone-400">Select a part or a wire to edit it.</p>;

  if (selection.kind === "wire") {
    const wire = project.wires.find((w) => w.id === selection.id);
    if (!wire) return null;
    const s = store.getState();
    return (
      <section aria-labelledby={`${id}-h`} className="flex flex-col gap-3 text-sm">
        <h2 id={`${id}-h`} className="font-semibold text-stone-100">
          Wire {wire.id}
        </h2>
        <p className="font-mono text-xs text-stone-400">
          {wire.from.part}:{wire.from.pin} → {wire.to.part}:{wire.to.pin}
        </p>
        <Field label="Color" htmlFor={`${id}-color`}>
          <select
            id={`${id}-color`}
            value={wire.color}
            onChange={(e) => s.setWireColor(wire.id, e.target.value)}
            className={inputClass}
          >
            {Object.keys(WIRE_COLORS).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <DeleteButton onClick={() => s.deleteWire(wire.id)} label="Delete wire" />
      </section>
    );
  }

  const part = project.parts.find((p) => p.id === selection.id);
  if (!part) return null;
  const def = partDef(part.type);
  const s = store.getState();
  const set = (key: string, value: string | number | boolean) => s.setProp(part.id, key, value);

  return (
    <section aria-labelledby={`${id}-h`} className="flex flex-col gap-3 text-sm">
      <h2 id={`${id}-h`} className="font-semibold text-stone-100">
        {def.label} <span className="font-mono text-stone-400">{part.id}</span>
      </h2>
      {part.type === "resistor" && (
        <Field label="Resistance" htmlFor={`${id}-r`}>
          <select
            id={`${id}-r`}
            value={Number(part.props.resistance ?? 220)}
            onChange={(e) => set("resistance", Number(e.target.value))}
            className={inputClass}
          >
            {RESISTOR_VALUES.map((v) => (
              <option key={v} value={v}>
                {ohms(v)}
              </option>
            ))}
          </select>
        </Field>
      )}
      {(part.type === "led" || part.type === "pushbutton") && (
        <Field label="Color" htmlFor={`${id}-c`}>
          <select
            id={`${id}-c`}
            value={String(part.props.color ?? "red")}
            onChange={(e) => set("color", e.target.value)}
            className={inputClass}
          >
            {(part.type === "led" ? LED_COLORS : BUTTON_COLORS).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
      )}
      {part.type === "potentiometer" && (
        <Field label={`Position (${Number(part.props.value ?? 0)} of 1023)`} htmlFor={`${id}-p`}>
          <input
            id={`${id}-p`}
            type="range"
            min={0}
            max={1023}
            value={Number(part.props.value ?? 0)}
            onChange={(e) => set("value", Number(e.target.value))}
            className="accent-sprout"
          />
        </Field>
      )}
      {part.type === "photoresistor" && (
        <Field label={`Light (${Number(part.props.lux ?? 500)} lux)`} htmlFor={`${id}-l`}>
          <input
            id={`${id}-l`}
            type="range"
            min={1}
            max={2000}
            value={Number(part.props.lux ?? 500)}
            onChange={(e) => set("lux", Number(e.target.value))}
            className="accent-sprout"
          />
        </Field>
      )}
      {part.type === "slide-switch" && (
        <Field label="Position" htmlFor={`${id}-s`}>
          <select
            id={`${id}-s`}
            value={Number(part.props.position ?? 0)}
            onChange={(e) => set("position", Number(e.target.value))}
            className={inputClass}
          >
            <option value={0}>Left (2 to 1)</option>
            <option value={1}>Right (2 to 3)</option>
          </select>
        </Field>
      )}
      <p className="text-xs text-stone-400">
        Rotation {part.rotation}°. Press R to rotate, arrow keys to move.
      </p>
      {part.type !== "arduino-uno" && (
        <DeleteButton onClick={() => s.deletePart(part.id)} label="Delete part" />
      )}
    </section>
  );
}

const inputClass =
  "rounded-md border border-stone-600 bg-stone-900 px-2 py-1 text-stone-100 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none";

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-stone-300">
        {label}
      </label>
      {children}
    </div>
  );
}

function DeleteButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="self-start rounded-md border border-red-400/60 px-3 py-1 text-red-300 hover:bg-red-500/10 focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:outline-none"
    >
      {label}
    </button>
  );
}
