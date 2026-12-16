"use client";
import {
  BOARD_IDS,
  checkCircuit,
  partDef,
  type BoardId,
  type Part,
  type Project,
} from "@iotsprout/circuit";
import { useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { useStore } from "zustand";
import { CodeEditor, type CodeEditorHandle } from "../editor/CodeEditor";
import { compileSketch } from "../editor/compile";
import type { CompileProblem } from "../editor/problems";
import { EXAMPLES, exampleById } from "../examples/examples";
import { ProjectBar } from "../projects/ProjectBar";
import { useProjectSession } from "../projects/useProjectSession";
import { SerialMonitor } from "../serial/SerialMonitor";
import { SerialPlotter } from "../serial/SerialPlotter";
import { parsePlotLine, PlotData, SerialLog } from "../serial/serial";
import { Canvas } from "./Canvas";
import { useWokwiElements } from "./elements";
import { Palette } from "./Palette";
import type { PartInput } from "./PartView";
import { PropertiesPanel } from "./PropertiesPanel";
import { createCanvasStore, emptyProject, type CanvasStore } from "./store";
import { useSimulation } from "./useSimulation";

const NEW_SKETCH = `void setup() {
  // runs once
}

void loop() {
  // runs over and over
}
`;

type Tab = "serial" | "plotter" | "problems";

/** The playground: a saved or example project in the workbench. */
export default function Playground() {
  const [exampleId, setExampleId] = useState(EXAMPLES[0]!.id);
  const example = exampleById(exampleId);
  const [store] = useState(() => createCanvasStore(structuredClone(EXAMPLES[0]!.project)));
  // Code is kept apart from the canvas store so circuit undo never reverts code edits.
  const [code, setCode] = useState(EXAMPLES[0]!.project.code);
  const bench = useRef<WorkbenchHandle>(null);

  /** Puts a project into the canvas and editor, resetting the run state. */
  const open = (next: Project) => {
    bench.current?.reset();
    store.getState().load(structuredClone(next));
    setCode(next.code);
  };
  const session = useProjectSession({
    store,
    code,
    initialName: EXAMPLES[0]!.title,
    open(next) {
      setExampleId("");
      open(next);
    },
  });

  const pick = (id: string) => {
    const next = id === "new" ? { ...emptyProject(), code: NEW_SKETCH } : exampleById(id)?.project;
    if (!next) return;
    if (session.dirty && !window.confirm("Replace your unsaved changes with this example?")) return;
    session.detach(next, id === "new" ? "Untitled project" : exampleById(id)!.title);
    setExampleId(id);
  };

  return (
    <Workbench
      ref={bench}
      store={store}
      code={code}
      onCode={setCode}
      header={
        <ProjectBar session={session} current={() => ({ ...store.getState().project, code })} />
      }
      toolbar={
        <>
          <label htmlFor="example" className="text-stone-300">
            Example
          </label>
          <select
            id="example"
            value={exampleId}
            onChange={(e) => pick(e.target.value)}
            className="rounded-md border border-stone-600 bg-stone-900 px-2 py-1 text-stone-100"
          >
            {exampleId === "" && <option value="">Choose an example…</option>}
            {EXAMPLES.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
            <option value="new">New sketch (empty board)</option>
          </select>
        </>
      }
      info={example && <span className="text-stone-400">{example.summary}</span>}
    />
  );
}

export interface WorkbenchHandle {
  /** Stops the simulation and clears compiler output and serial, before a new project opens. */
  reset(): void;
}

/**
 * Circuit canvas, code editor and serial tools for the project in `store` and `code`.
 * Run compiles the sketch and simulates it.
 */
export function Workbench({
  store,
  code,
  onCode,
  header,
  toolbar,
  info,
  ref,
}: {
  store: CanvasStore;
  code: string;
  onCode(code: string): void;
  /** Shown above the run bar. */
  header?: ReactNode;
  /** Shown before the Run button. */
  toolbar?: ReactNode;
  /** Shown after the run state. */
  info?: ReactNode;
  ref?: Ref<WorkbenchHandle>;
}) {
  const ready = useWokwiElements();
  const project = useStore(store, (s) => s.project);
  const [compiling, setCompiling] = useState(false);
  const [problems, setProblems] = useState<CompileProblem[]>([]);
  const [compileError, setCompileError] = useState<string>();
  const [compileLog, setCompileLog] = useState("");
  const [tab, setTab] = useState<Tab>("serial");
  const editor = useRef<CodeEditorHandle>(null);
  const abort = useRef<AbortController | undefined>(undefined);

  const [log] = useState(() => new SerialLog());
  const [plot] = useState(() => new PlotData());
  const [serialVersion, setSerialVersion] = useState(0);
  const sim = useSimulation(store, {
    onSerial(text) {
      for (const line of log.append(text)) {
        const values = parsePlotLine(line);
        if (values) plot.add(values);
      }
      setSerialVersion((v) => v + 1);
    },
  });
  const warnings = useMemo(
    () => checkCircuit(project, sim.frame?.board),
    [project, sim.frame?.board],
  );

  const onPartInput = (part: Part): PartInput | undefined => {
    const s = store.getState();
    const live = (key: string, value: string | number | boolean) =>
      s.setProp(part.id, key, value, { history: false });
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
            const bits = Number(
              store.getState().project.parts.find((p) => p.id === part.id)?.props.bits ?? 0,
            );
            s.setProp(part.id, "bits", bits ^ (1 << index));
          },
        };
      case "membrane-keypad":
      case "membrane-keypad-4x3":
        return {
          event: (name, detail) => {
            const key = (detail as { key?: unknown } | undefined)?.key;
            if (typeof key !== "string") return;
            const held = String(
              store.getState().project.parts.find((p) => p.id === part.id)?.props.pressed ?? "",
            );
            if (name === "button-press" && !held.includes(key)) live("pressed", held + key);
            if (name === "button-release") live("pressed", held.replace(key, ""));
          },
        };
      case "ir-remote":
        return {
          event: (name, detail) => {
            const code = (detail as { irCode?: unknown } | undefined)?.irCode;
            if (name === "button-press" && typeof code === "number")
              sim.input(part.id, "press", code);
            if (name === "button-release") sim.input(part.id, "press", -1);
          },
        };
      case "rotary-encoder":
        return {
          press: (pressed) => live("pressed", pressed),
          event: (name) => {
            if (name === "rotate-cw") sim.input(part.id, "turn", 1);
            if (name === "rotate-ccw") sim.input(part.id, "turn", -1);
          },
        };
      case "rotary-dialer":
        return {
          event: (name, detail) => {
            const digit = (detail as { digit?: unknown } | undefined)?.digit;
            if (name === "dial" && typeof digit === "number") sim.input(part.id, "dial", digit);
          },
        };
      default:
        return undefined;
    }
  };
  // Device outputs (LCD text, pixels, angles) over the resolver's part states.
  const live = useMemo(() => {
    const merged: Record<string, Record<string, unknown>> = { ...sim.frame?.props };
    for (const [id, view] of Object.entries(sim.devices)) merged[id] = { ...merged[id], ...view };
    return sim.running ? merged : undefined;
  }, [sim.frame?.props, sim.devices, sim.running]);

  const stop = () => {
    abort.current?.abort();
    abort.current = undefined;
    setCompiling(false);
    sim.stop();
  };

  const clearSerial = () => {
    log.clear();
    plot.clear();
    setSerialVersion((v) => v + 1);
  };

  const run = async () => {
    stop();
    clearSerial();
    setCompileError(undefined);
    setCompiling(true);
    const ctrl = new AbortController();
    abort.current = ctrl;
    let result;
    try {
      result = await compileSketch(code, ctrl.signal, store.getState().project.board);
    } catch {
      return; // stopped while compiling
    }
    if (abort.current !== ctrl) return;
    abort.current = undefined;
    setCompiling(false);
    setProblems(result.errors);
    setCompileLog(result.log);
    if (!result.ok) {
      const n = result.errors.filter((e) => e.severity !== "warning").length;
      setCompileError(
        result.message ?? (n ? `${n} compile ${n === 1 ? "error" : "errors"}` : "Compile failed"),
      );
      setTab("problems");
      return;
    }
    await sim.start(result);
  };

  useImperativeHandle(ref, () => ({
    reset() {
      stop();
      setProblems([]);
      setCompileError(undefined);
      setCompileLog("");
      clearSerial();
    },
  }));

  const state = compiling
    ? "compiling"
    : compileError
      ? "compile-error"
      : sim.state === "loading"
        ? "loading"
        : sim.state;
  const busy = compiling || sim.running || sim.state === "loading";

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <aside className="flex shrink-0 flex-col gap-4 overflow-y-auto border-b border-stone-800 p-3 lg:w-60 lg:border-r lg:border-b-0">
        <h2 className="text-sm font-semibold text-stone-300">Parts</h2>
        {ready && <Palette store={store} />}
        <PropertiesPanel
          store={store}
          onAction={sim.running ? (part, name) => sim.input(part, name, true) : undefined}
        />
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
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {header}
        <div className="flex flex-wrap items-center gap-3 border-b border-stone-800 px-4 py-2 text-sm">
          {toolbar}
          <label htmlFor="board" className="text-stone-300">
            Board
          </label>
          <select
            id="board"
            value={project.board}
            disabled={busy}
            onChange={(e) => store.getState().setBoard(e.target.value as BoardId)}
            className="rounded-md border border-stone-600 bg-stone-900 px-2 py-1 text-stone-100 disabled:opacity-60"
          >
            {BOARD_IDS.map((b) => (
              <option key={b} value={b}>
                {partDef(b).label}
              </option>
            ))}
          </select>
          {busy ? (
            <button type="button" onClick={stop} className={buttonClass}>
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void run()}
              className={`${buttonClass} bg-sprout text-ink hover:bg-sprout-deep`}
            >
              Run
            </button>
          )}
          <span
            role="status"
            data-testid="run-state"
            data-state={state}
            className={
              state === "error" || state === "compile-error" ? "text-red-400" : "text-stone-400"
            }
          >
            {state === "compiling"
              ? "Compiling…"
              : state === "compile-error"
                ? `Compile failed: ${compileError}`
                : state === "loading"
                  ? "Loading…"
                  : state === "running"
                    ? "Running"
                    : state === "error"
                      ? `Error: ${sim.error}`
                      : "Stopped"}
          </span>
          {info}
        </div>

        <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
          <main className="relative min-h-[50vh] min-w-0 flex-1 xl:min-h-0">
            {ready ? (
              <Canvas store={store} running={sim.running} live={live} onPartInput={onPartInput} />
            ) : (
              <p className="p-4 text-stone-400">Loading parts…</p>
            )}
          </main>

          <section
            aria-label="Code"
            className="flex min-h-0 shrink-0 flex-col border-t border-stone-800 xl:w-[44%] xl:border-t-0 xl:border-l"
          >
            <div className="h-[45vh] min-h-0 xl:h-auto xl:flex-[3]">
              <CodeEditor value={code} onChange={onCode} problems={problems} ref={editor} />
            </div>
            <div className="flex h-72 min-h-0 flex-col border-t border-stone-800 xl:h-auto xl:flex-[2]">
              <div role="tablist" aria-label="Output" className="flex gap-1 px-2 pt-2 text-sm">
                {(
                  [
                    ["serial", "Serial monitor"],
                    ["plotter", "Serial plotter"],
                    ["problems", `Problems${problems.length ? ` (${problems.length})` : ""}`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`tab-${id}`}
                    aria-selected={tab === id}
                    aria-controls={`panel-${id}`}
                    onClick={() => setTab(id)}
                    className={`rounded-t-md px-3 py-1 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none ${tab === id ? "bg-stone-800 text-stone-100" : "text-stone-400 hover:text-stone-200"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div
                role="tabpanel"
                id={`panel-${tab}`}
                aria-labelledby={`tab-${tab}`}
                className="min-h-0 flex-1 bg-stone-800/40 p-2"
              >
                {tab === "serial" && (
                  <SerialMonitor
                    log={log}
                    version={serialVersion}
                    onSend={sim.writeSerial}
                    onClear={clearSerial}
                    canSend={sim.running}
                  />
                )}
                {tab === "plotter" && <SerialPlotter data={plot} version={serialVersion} />}
                {tab === "problems" && (
                  <Problems
                    problems={problems}
                    message={compileError}
                    log={compileLog}
                    onPick={(p) => editor.current?.reveal(p.line, p.column)}
                  />
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function Problems({
  problems,
  message,
  log,
  onPick,
}: {
  problems: CompileProblem[];
  message?: string;
  log: string;
  onPick(p: CompileProblem): void;
}) {
  if (!problems.length)
    return (
      <div className="flex h-full min-h-0 flex-col gap-2 text-sm">
        <p className={message ? "text-red-400" : "text-stone-400"}>
          {message ?? "No compiler errors."}
        </p>
        {message && log && (
          <pre className="min-h-0 flex-1 overflow-auto rounded-md bg-stone-900 p-2 font-mono text-xs text-stone-300">
            {log}
          </pre>
        )}
      </div>
    );
  return (
    <ul data-testid="problems" className="flex h-full flex-col gap-1 overflow-auto text-sm">
      {problems.map((p, i) => (
        <li key={i}>
          <button
            type="button"
            onClick={() => onPick(p)}
            className="flex w-full gap-2 rounded-md px-2 py-1 text-left hover:bg-stone-800 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
          >
            <span className={p.severity === "warning" ? "text-signal" : "text-red-400"}>
              {p.severity === "warning" ? "Warning" : "Error"}
            </span>
            <span className="font-mono text-stone-400">
              {p.file}:{p.line}:{p.column}
            </span>
            <span className="text-stone-100">{p.message}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const buttonClass =
  "rounded-md border border-stone-600 px-3 py-1 font-medium focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none";
