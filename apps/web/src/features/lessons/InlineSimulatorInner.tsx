"use client";
import type { Project } from "@iotsprout/circuit";
import { useState } from "react";
import { Canvas } from "../canvas/Canvas";
import { useWokwiElements } from "../canvas/elements";
import { partInputs } from "../canvas/PartView";
import { createCanvasStore } from "../canvas/store";
import { useSimulation } from "../canvas/useSimulation";

/**
 * Runs firmware the content build already compiled, so it needs no compiler. Changes made
 * here stay here: it has its own store and never touches the learner's work.
 */
export default function InlineSimulatorInner({ project, hex }: { project: Project; hex: string }) {
  const ready = useWokwiElements();
  const [store] = useState(() => createCanvasStore(structuredClone(project)));
  const sim = useSimulation(store);
  const [onPartInput] = useState(() => partInputs(store));
  return (
    <figure
      className="my-3 overflow-hidden rounded-md border border-stone-700"
      data-testid="inline-simulator"
    >
      <div className="relative h-64">
        {ready ? (
          <Canvas
            store={store}
            running={sim.running}
            live={sim.frame?.props}
            onPartInput={onPartInput}
          />
        ) : (
          <p className="p-3 text-stone-400">Loading parts…</p>
        )}
      </div>
      <figcaption className="flex items-center gap-3 border-t border-stone-700 px-3 py-2 text-sm">
        {sim.running || sim.state === "loading" ? (
          <button type="button" onClick={sim.stop} className={button}>
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void sim.start(hex)}
            className={`${button} bg-sprout text-ink`}
          >
            Run this example
          </button>
        )}
        <span role="status" className={sim.state === "error" ? "text-red-400" : "text-stone-400"}>
          {sim.state === "error" ? `Error: ${sim.error}` : sim.running ? "Running" : "Stopped"}
        </span>
      </figcaption>
    </figure>
  );
}

const button =
  "rounded-md border border-stone-600 px-3 py-1 font-medium focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none";
