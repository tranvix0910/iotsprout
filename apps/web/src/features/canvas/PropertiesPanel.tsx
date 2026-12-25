"use client";
import { formatSi, parseSi, partDef } from "@iotsprout/circuit";
import { Fragment, useId, useState } from "react";
import { useStore } from "zustand";
import { WIRE_COLORS } from "./colors";
import type { CanvasStore } from "./store";

export const LED_COLORS = ["red", "green", "blue", "yellow", "orange", "white", "purple"];
export const BUTTON_COLORS = ["red", "green", "blue", "yellow", "black", "white"];
/** Common E12 values a beginner kit has. */
/** E6/E12 values, the same list as the analog resistor's presets in packages/circuit. */
export const RESISTOR_VALUES = [
  100, 220, 330, 470, 1000, 2200, 4700, 10000, 22000, 47000, 100000, 1000000,
];

const ohms = (v: number) => (v >= 1e6 ? `${v / 1e6} MΩ` : v >= 1000 ? `${v / 1000} kΩ` : `${v} Ω`);

/** Edits the selected part's props or wire's colour. Every change is saved in the project. */
export function PropertiesPanel({
  store,
  onAction,
}: {
  store: CanvasStore;
  /** While running: send a one-off input (PIR motion) to a part's device. */
  onAction?: (part: string, name: string) => void;
}) {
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
            {[...new Set([Number(part.props.resistance ?? 220), ...RESISTOR_VALUES])]
              .sort((a, b) => a - b)
              .map((v) => (
                <option key={v} value={v}>
                  {ohms(v)}
                </option>
              ))}
          </select>
        </Field>
      )}
      {part.type === "resistor" && (
        <ValueInput key={part.id} name="resistance" unit="Ω" set={(v) => set("resistance", v)} />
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
      <AnalogPresets part={part} set={set} />
      <p className="text-xs text-stone-400">
        Rotation {part.rotation}°. Press R to rotate, arrow keys to move.
      </p>
      <ModelInputs
        part={part}
        set={set}
        onAction={onAction && ((name) => onAction(part.id, name))}
      />
      {!def.board && <DeleteButton onClick={() => s.deletePart(part.id)} label="Delete part" />}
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

/**
 * Value pickers for an analog part's preset props: capacitance, inductance, supply voltage,
 * signal shape and frequency. A value set outside the presets (an imported project) stays listed.
 */
function AnalogPresets({
  part,
  set,
}: {
  part: { id: string; type: string; props: Record<string, string | number | boolean> };
  set(key: string, value: string | number | boolean): void;
}) {
  const id = useId();
  const def = partDef(part.type);
  const presets = def.analog?.presets ?? {};
  return (
    <>
      {Object.entries(presets).map(([key, { unit, values }]) => {
        const current = part.props[key] ?? def.defaults?.[key];
        const numeric = typeof values[0] === "number";
        const options =
          current === undefined || values.includes(current as never)
            ? values
            : [current, ...values];
        return (
          <Fragment key={key}>
            <Field label={key[0]!.toUpperCase() + key.slice(1)} htmlFor={`${id}-${key}`}>
              <select
                id={`${id}-${key}`}
                value={String(current)}
                onChange={(e) => set(key, numeric ? Number(e.target.value) : e.target.value)}
                className={inputClass}
              >
                {options.map((v) => (
                  <option key={String(v)} value={String(v)}>
                    {typeof v === "number" ? formatSi(v, unit) : String(v)}
                  </option>
                ))}
              </select>
            </Field>
            {numeric && (
              <ValueInput key={part.id} name={key} unit={unit} set={(v) => set(key, v)} />
            )}
          </Fragment>
        );
      })}
    </>
  );
}

/** Types a value that is not in a picker, the way it is printed on parts: 4k7, 33n, 1.8. */
function ValueInput({ name, unit, set }: { name: string; unit: string; set(value: number): void }) {
  const id = useId();
  const [bad, setBad] = useState(false);
  // Only a voltage can be zero or negative (a generator's offset); the rest are sizes.
  const parse = (text: string) => {
    const v = parseSi(text, unit);
    return v === undefined || (unit !== "V" && v <= 0) ? undefined : v;
  };
  return (
    <Field label={`Other value for ${name}`} htmlFor={id}>
      <input
        id={id}
        placeholder={`e.g. ${{ Ω: "4k7", F: "33n", H: "2m2", Hz: "440", V: "1.8" }[unit] ?? "1"}`}
        aria-invalid={bad}
        aria-describedby={bad ? `${id}-e` : undefined}
        onChange={() => setBad(false)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          if (!e.target.value.trim()) return;
          const v = parse(e.target.value);
          if (v === undefined) return setBad(true);
          e.target.value = "";
          set(v);
        }}
        className={inputClass}
      />
      {bad && (
        <p id={`${id}-e`} role="alert" className="text-red-400">
          Not a value in {unit}. Try 4k7, 33n or 1.8.
        </p>
      )}
    </Field>
  );
}

/** A slider for one numeric part prop: [prop, label, min, max, step, unit]. */
type Slider = [string, string, number, number, number, string];

/**
 * Settable inputs of parts run by device models or the resolver. Each is a part prop, so it is
 * saved with the project and, while running, sent to the part's device as it changes.
 */
export const SLIDERS: Record<string, Slider[]> = {
  dht22: [
    ["temperature", "Temperature", -40, 80, 0.5, "°C"],
    ["humidity", "Humidity", 0, 100, 1, "%"],
  ],
  "hc-sr04": [["distance", "Distance", 2, 400, 1, "cm"]],
  "ntc-temperature-sensor": [["temperature", "Temperature", -24, 80, 1, "°C"]],
  "gas-sensor": [["ppm", "Gas", 100, 10000, 50, "ppm"]],
  "flame-sensor": [["flame", "Flame", 0, 1, 0.05, ""]],
  "big-sound-sensor": [
    ["level", "Loudness", 0, 1, 0.05, ""],
    ["frequency", "Pitch", 50, 5000, 50, "Hz"],
  ],
  "small-sound-sensor": [
    ["level", "Loudness", 0, 1, 0.05, ""],
    ["frequency", "Pitch", 50, 5000, 50, "Hz"],
  ],
  "heart-beat-sensor": [["bpm", "Heart rate", 30, 200, 1, "bpm"]],
  hx711: [["load", "Weight", 0, 50, 0.1, "kg"]],
  mpu6050: [
    ["accelX", "Acceleration X", -2, 2, 0.05, "g"],
    ["accelY", "Acceleration Y", -2, 2, 0.05, "g"],
    ["accelZ", "Acceleration Z", -2, 2, 0.05, "g"],
    ["rotationX", "Rotation X", -250, 250, 1, "°/s"],
    ["rotationY", "Rotation Y", -250, 250, 1, "°/s"],
    ["rotationZ", "Rotation Z", -250, 250, 1, "°/s"],
    ["temperature", "Temperature", -40, 85, 0.5, "°C"],
  ],
  "slide-potentiometer": [["value", "Position", 0, 1023, 1, ""]],
  bmp280: [
    ["temperature", "Temperature", -40, 85, 0.1, "°C"],
    ["pressure", "Pressure", 300, 1100, 0.25, "hPa"],
  ],
  photodiode: [["lux", "Light", 0, 2000, 10, "lux"]],
  "photodiode-module": [["lux", "Light", 0, 2000, 10, "lux"]],
  dht11: [
    ["temperature", "Temperature", 0, 50, 1, "°C"],
    ["humidity", "Humidity", 20, 90, 1, "%"],
  ],
  ds18b20: [["temperature", "Temperature", -55, 125, 0.5, "°C"]],
  "soil-moisture": [["moisture", "Moisture", 0, 100, 1, "%"]],
  "gps-neo6m": [
    ["latitude", "Latitude", -90, 90, 0.00001, "°"],
    ["longitude", "Longitude", -180, 180, 0.00001, "°"],
    ["altitude", "Altitude", -100, 5000, 1, "m"],
    ["speed", "Speed", 0, 200, 0.5, "km/h"],
    ["course", "Course", 0, 359, 1, "°"],
    ["satellites", "Satellites", 3, 12, 1, ""],
  ],
  ds3231: [["temperature", "Temperature", -40, 85, 0.25, "°C"]],
  "dc-motor": [["rpm", "Speed at 5 V", 10, 1000, 10, "rpm"]],
  esc: [
    ["kv", "Motor Kv", 100, 5000, 50, "rpm/V"],
    ["volts", "Battery", 3.7, 25.2, 0.1, "V"],
  ],
  vl53l0x: [["distance", "Distance", 0, 2500, 1, "mm"]],
  vl53l1x: [["distance", "Distance", 0, 4500, 1, "mm"]],
  qmc5883l: [["heading", "Heading", 0, 359, 1, "°"]],
  hmc5883l: [["heading", "Heading", 0, 359, 1, "°"]],
  ms5837: [
    ["depth", "Depth", 0, 50, 0.01, "m"],
    ["temperature", "Water temperature", -20, 85, 0.1, "°C"],
  ],
  ina219: [
    ["busVoltage", "Bus voltage", 0, 26, 0.01, "V"],
    ["current", "Current", -3.2, 3.2, 0.01, "A"],
  ],
  tcs34725: [
    ["r", "Red", 0, 255, 1, ""],
    ["g", "Green", 0, 255, 1, ""],
    ["b", "Blue", 0, 255, 1, ""],
    ["brightness", "Light", 0, 4, 0.05, ""],
  ],
  "ir-obstacle": [
    ["distance", "Object distance", 0, 100, 0.5, "cm"],
    ["range", "Trimmer range", 2, 30, 1, "cm"],
  ],
  "wind-sensor": [
    ["speed", "Wind speed", 0, 100, 0.5, "km/h"],
    ["direction", "Wind from", 0, 337.5, 22.5, "°"],
  ],
  "emg-sensor": [["activation", "Muscle activation", 0, 1, 0.01, ""]],
  fsr: [["force", "Force on the pad", 0, 20, 0.1, "N"]],
  "touch-panel": [
    ["x", "Touch X", 0, 1, 0.01, ""],
    ["y", "Touch Y", 0, 1, 0.01, ""],
  ],
  "rc-receiver": [
    ["ch1", "Channel 1 (roll)", 1000, 2000, 5, "µs"],
    ["ch2", "Channel 2 (pitch)", 1000, 2000, 5, "µs"],
    ["ch3", "Channel 3 (throttle)", 1000, 2000, 5, "µs"],
    ["ch4", "Channel 4 (yaw)", 1000, 2000, 5, "µs"],
  ],
  "analog-joystick": [
    ["x", "Horizontal", -1, 1, 0.05, ""],
    ["y", "Vertical", -1, 1, 0.05, ""],
  ],
};

/** Inputs of a part that are not plain props: switches and key text. */
function ModelInputs({
  part,
  set,
  onAction,
}: {
  part: { id: string; type: string; props: Record<string, string | number | boolean> };
  set(key: string, value: string | number | boolean): void;
  /** Sends a one-off input to the running device ("motion"); absent while stopped. */
  onAction?: (name: string) => void;
}) {
  const id = useId();
  const sliders = SLIDERS[part.type] ?? [];
  const def = partDef(part.type);
  return (
    <>
      {sliders.map(([key, label, min, max, step, unit]) => {
        const value = Number(part.props[key] ?? def.defaults?.[key] ?? min);
        return (
          <Field
            key={key}
            label={`${label} (${value}${unit ? ` ${unit}` : ""})`}
            htmlFor={`${id}-${key}`}
          >
            <input
              id={`${id}-${key}`}
              type="range"
              min={min}
              max={max}
              step={step}
              value={value}
              onChange={(e) => set(key, Number(e.target.value))}
              className="accent-sprout"
            />
          </Field>
        );
      })}
      {part.type === "ds3231" && (
        <Field label="Clock at start" htmlFor={`${id}-clock`}>
          <select
            id={`${id}-clock`}
            value={part.props.initTime === "none" ? "none" : String(part.props.initTime ?? "now")}
            onChange={(e) => set("initTime", e.target.value)}
            className={inputClass}
          >
            <option value="now">Battery kept the time (this computer&apos;s clock)</option>
            <option value="none">No battery (fresh chip)</option>
            {part.props.initTime !== undefined &&
              part.props.initTime !== "now" &&
              part.props.initTime !== "none" && (
                <option value={String(part.props.initTime)}>
                  Battery kept the time ({String(part.props.initTime)})
                </option>
              )}
          </select>
        </Field>
      )}
      {part.type === "tilt-switch" && (
        <label className="flex items-center gap-2 text-stone-300">
          <input
            type="checkbox"
            checked={part.props.tilted === true}
            onChange={(e) => set("tilted", e.target.checked)}
            className="accent-sprout"
          />
          Tilted
        </label>
      )}
      {(part.type === "line-sensor" || part.type === "line-sensor-5") &&
        (part.type === "line-sensor" ? [1, 2, 3] : [1, 2, 3, 4, 5]).map((n) => (
          <label key={n} className="flex items-center gap-2 text-stone-300">
            <input
              type="checkbox"
              checked={part.props[`line${n}`] === true}
              onChange={(e) => set(`line${n}`, e.target.checked)}
              className="accent-sprout"
            />
            Line under sensor {n}
          </label>
        ))}
      {part.type === "ttp223" && (
        <>
          <label className="flex items-center gap-2 text-stone-300">
            <input
              type="checkbox"
              checked={part.props.activeLow === true}
              onChange={(e) => set("activeLow", e.target.checked)}
              className="accent-sprout"
            />
            Jumper A closed (active low)
          </label>
          <label className="flex items-center gap-2 text-stone-300">
            <input
              type="checkbox"
              checked={part.props.toggle === true}
              onChange={(e) => set("toggle", e.target.checked)}
              className="accent-sprout"
            />
            Jumper B closed (toggle)
          </label>
          <p className="text-xs text-stone-400">Tap the touch pad while running.</p>
        </>
      )}
      {part.type === "l298n" &&
        (["enaJumper", "enbJumper"] as const).map((key) => (
          <label key={key} className="flex items-center gap-2 text-stone-300">
            <input
              type="checkbox"
              checked={part.props[key] !== false}
              onChange={(e) => set(key, e.target.checked)}
              className="accent-sprout"
            />
            {key === "enaJumper" ? "ENA" : "ENB"} jumper on (motor {key === "enaJumper" ? "A" : "B"}{" "}
            always enabled)
          </label>
        ))}
      {part.type === "limit-switch" && (
        <label className="flex items-center gap-2 text-stone-300">
          <input
            type="checkbox"
            checked={part.props.pressed === true}
            onChange={(e) => set("pressed", e.target.checked)}
            className="accent-sprout"
          />
          Pressed
        </label>
      )}
      {part.type === "touch-panel" && (
        <label className="flex items-center gap-2 text-stone-300">
          <input
            type="checkbox"
            checked={part.props.touched === true}
            onChange={(e) => set("touched", e.target.checked)}
            className="accent-sprout"
          />
          Touched
        </label>
      )}
      {part.type === "rc-receiver" && (
        <label className="flex items-center gap-2 text-stone-300">
          <input
            type="checkbox"
            checked={part.props.connected !== false}
            onChange={(e) => set("connected", e.target.checked)}
            className="accent-sprout"
          />
          Transmitter on (link up)
        </label>
      )}
      {part.type === "qtr-8" && (
        <fieldset className="flex flex-wrap gap-2 text-stone-300">
          <legend className="mb-1">Sensors over the black line</legend>
          {Array.from({ length: 8 }, (_, i) => {
            const line = String(part.props.line ?? def.defaults?.line ?? "00000000").padEnd(8, "0");
            return (
              <label key={i} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={line[i] === "1"}
                  onChange={(e) =>
                    set(
                      "line",
                      line.slice(0, i) + (e.target.checked ? "1" : "0") + line.slice(i + 1, 8),
                    )
                  }
                  className="accent-sprout"
                />
                {i + 1}
              </label>
            );
          })}
        </fieldset>
      )}
      {part.type === "gps-neo6m" && (
        <label className="flex items-center gap-2 text-stone-300">
          <input
            type="checkbox"
            checked={part.props.fix !== false}
            onChange={(e) => set("fix", e.target.checked)}
            className="accent-sprout"
          />
          Satellite fix
        </label>
      )}
      {part.type === "mfrc522" && (
        <>
          <label className="flex items-center gap-2 text-stone-300">
            <input
              type="checkbox"
              checked={part.props.card === true}
              onChange={(e) => set("card", e.target.checked)}
              className="accent-sprout"
            />
            Card on the reader
          </label>
          <Field label="Card UID (4 hex bytes)" htmlFor={`${id}-uid`}>
            <input
              // Uncontrolled while typing; a different reader gets its own box.
              key={part.id}
              id={`${id}-uid`}
              type="text"
              defaultValue={String(part.props.uid ?? def.defaults?.uid ?? "")}
              // Saved (and sent to the running reader) once it is 4 hex bytes.
              onChange={(e) => {
                const hex = e.target.value.replace(/[\s:-]/g, "");
                if (/^[0-9a-fA-F]{8}$/.test(hex))
                  set("uid", hex.toUpperCase().match(/../g)!.join(" "));
              }}
              spellCheck={false}
              className={`${inputClass} font-mono`}
            />
          </Field>
        </>
      )}
      {part.type === "dip-switch-8" && (
        <fieldset className="flex flex-wrap gap-2 text-stone-300">
          <legend className="mb-1">Switches</legend>
          {Array.from({ length: 8 }, (_, i) => {
            const bits = Number(part.props.bits ?? 0);
            return (
              <label key={i} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={((bits >> i) & 1) === 1}
                  onChange={(e) =>
                    set("bits", e.target.checked ? bits | (1 << i) : bits & ~(1 << i))
                  }
                  className="accent-sprout"
                />
                {i + 1}
              </label>
            );
          })}
        </fieldset>
      )}
      {part.type === "pir-motion-sensor" && onAction && (
        <button
          type="button"
          onClick={() => onAction("motion")}
          className="self-start rounded-md border border-stone-600 px-3 py-1 text-stone-100 hover:border-sprout focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
        >
          Wave in front of it
        </button>
      )}
      {(part.type === "membrane-keypad" || part.type === "membrane-keypad-4x3") && (
        <p className="text-xs text-stone-400">Press keys on the keypad while running.</p>
      )}
      {part.type === "ir-remote" && (
        <p className="text-xs text-stone-400">Press the remote&rsquo;s buttons while running.</p>
      )}
      {part.type === "rotary-encoder" && (
        <p className="text-xs text-stone-400">Turn the knob (drag or arrow keys) while running.</p>
      )}
    </>
  );
}
