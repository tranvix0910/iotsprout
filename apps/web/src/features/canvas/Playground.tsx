"use client";
import { checkCircuit, type Part } from "@iotsprout/circuit";
import { useMemo, useState } from "react";
import { useStore } from "zustand";
import { Canvas } from "./Canvas";
import { useWokwiElements } from "./elements";
import { EXAMPLES } from "./examples";
import { Palette } from "./Palette";
import type { PartInput } from "./PartView";
import { PropertiesPanel } from "./PropertiesPanel";
import { createCanvasStore } from "./store";
import { useSimulation } from "./useSimulation";

/** Circuit canvas with built-in example firmware. Phase 5 adds the code editor and compiler. */
export default function Playground() {
  const ready = useWokwiElements();
  const [exampleId, setExampleId] = useState(EXAMPLES[0]!.id);
  const example = EXAMPLES.find((e) => e.id === exampleId) ?? EXAMPLES[0]!;
  const [store] = useState(() => createCanvasStore(structuredClone(example.project)));
  const project = useStore(store, (s) => s.project);
  const sim = useSimulation(store);
  const warnings = useMemo(
    () => checkCircuit(project, sim.frame?.board),
    [project, sim.frame?.board],
  );

  const onPartInput = (part: Part): PartInput | undefined => {
    const s = store.getState();
    if (part.type === "pushbutton")
      return { press: (pressed) => s.setProp(part.id, "pressed", pressed, { history: false }) };
    if (part.type === "potentiometer") return { input: (v) => s.setProp(part.id, "value", v) };
    if (part.type === "slide-switch") return { input: (v) => s.setProp(part.id, "position", v) };
    return undefined;
  };

  const pick = (id: string) => {
    const next = EXAMPLES.find((e) => e.id === id);
    if (!next) return;
    sim.stop();
    setExampleId(id);
    store.getState().load(structuredClone(next.project));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <aside className="flex shrink-0 flex-col gap-2 border-b border-stone-800 p-3 lg:w-64 lg:gap-4 lg:border-r lg:border-b-0 lg:p-4">
        <h2 className="text-sm font-semibold text-stone-300">Parts</h2>
        {ready && <Palette store={store} />}
      </aside>

      <main className="relative flex min-h-[60vh] min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-3 border-b border-stone-800 px-4 py-2 text-sm">
          <label htmlFor="example" className="text-stone-300">
            Example
          </label>
          <select
            id="example"
            value={exampleId}
            onChange={(e) => pick(e.target.value)}
            className="rounded-md border border-stone-600 bg-stone-900 px-2 py-1 text-stone-100"
          >
            {EXAMPLES.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
          </select>
          {sim.running || sim.state === "loading" ? (
            <button type="button" onClick={sim.stop} className={buttonClass}>
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void sim.start(example.hex)}
              className={`${buttonClass} bg-sprout text-ink hover:bg-sprout-deep`}
            >
              Run
            </button>
          )}
          <span role="status" className="text-stone-400" data-testid="run-state">
            {sim.state === "running"
              ? "Running"
              : sim.state === "loading"
                ? "Loading…"
                : sim.state === "error"
                  ? `Error: ${sim.error}`
                  : "Stopped"}
          </span>
          <span className="text-stone-400">{example.summary}</span>
        </div>
        <div className="relative min-h-0 flex-1">
          {ready ? (
            <Canvas
              store={store}
              running={sim.running}
              live={sim.frame?.props}
              onPartInput={onPartInput}
            />
          ) : (
            <p className="p-4 text-stone-400">Loading parts…</p>
          )}
        </div>
      </main>

      <aside className="flex shrink-0 flex-col gap-6 border-stone-800 p-4 lg:w-72 lg:border-l">
        <PropertiesPanel store={store} />
        <section aria-labelledby="warnings-h" className="flex flex-col gap-2 text-sm">
          <h2 id="warnings-h" className="font-semibold text-stone-100">
            Circuit check
          </h2>
          {warnings.length ? (
            <ul className="flex flex-col gap-2" data-testid="warnings">
              {warnings.map((w, i) => (
                <li
                  key={i}
                  className="rounded-md border border-sprout/40 bg-sprout/10 p-2 text-signal"
                >
                  <button
                    type="button"
                    className="text-left"
                    onClick={() =>
                      w.parts[0] && store.getState().select({ kind: "part", id: w.parts[0] })
                    }
                  >
                    {w.message}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-stone-400">No problems found.</p>
          )}
        </section>
        <section aria-labelledby="serial-h" className="flex flex-col gap-2 text-sm">
          <h2 id="serial-h" className="font-semibold text-stone-100">
            Serial output
          </h2>
          <pre
            data-testid="serial"
            aria-live="polite"
            className="h-32 overflow-auto rounded-md bg-stone-900 p-2 font-mono text-xs text-stone-200"
          >
            {sim.serial.split(/\r?\n/).slice(-12).join("\n")}
          </pre>
        </section>
      </aside>
    </div>
  );
}

const buttonClass =
  "rounded-md border border-stone-600 px-3 py-1 font-medium focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none";
