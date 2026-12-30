"use client";
import dynamic from "next/dynamic";
import { BOARD_IDS, checkCircuit, partDef, type BoardId, type Project } from "@iotsprout/circuit";
import { usesNetwork } from "@iotsprout/sim-core";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { flushSync } from "react-dom";
import { useStore } from "zustand";
import { CodeEditor, type CodeEditorHandle } from "../editor/CodeEditor";
import { compileSketch } from "../editor/compile";
import type { CompileProblem } from "../editor/problems";
import { EXAMPLES, exampleById as circuitExample } from "../examples/examples";
import { loadRobotExample, newRobotProject, ROBOT_EXAMPLE_LIST } from "../robot/examples";
import { NetworkPanel } from "../iot/NetworkPanel";
import { ProjectBar } from "../projects/ProjectBar";
import { useProjectSession } from "../projects/useProjectSession";
import { SerialMonitor } from "../serial/SerialMonitor";
import { SerialPlotter } from "../serial/SerialPlotter";
import { parsePlotLine, PlotData, SerialLog } from "../serial/serial";
import { CollapseButton, PanelRail, Splitter, useCollapsed } from "@/components/Splitter";
import { Canvas } from "./Canvas";
import { useWokwiElements } from "./elements";
import { Palette } from "./Palette";
import { partInputs } from "./PartView";
import { PropertiesPanel } from "./PropertiesPanel";
import { createCanvasStore, emptyProject, type CanvasStore } from "./store";
import { useSimulation } from "./useSimulation";
import { robotOf } from "../robot/project";

// The Sandbox tab and everything 3D load only for robot projects (T15.7).
const SandboxView = dynamic(() => import("../robot/SandboxView"), {
  ssr: false,
  loading: () => <p className="p-4 text-stone-400">Loading the sandbox…</p>,
});

// The circuit's 3D view loads only when the learner switches to it.
const Circuit3D = dynamic(() => import("./Circuit3D"), {
  ssr: false,
  loading: () => <p className="p-4 text-stone-400">Loading the 3D view…</p>,
});

// The Robot Builder and World Editor load only when their tab is opened (T15.8, T15.9).
const RobotBuilder = dynamic(() => import("../robot/builder/RobotBuilder"), {
  ssr: false,
  loading: () => <p className="p-4 text-stone-400">Loading the robot builder…</p>,
});
const WorldEditor = dynamic(() => import("../robot/world-editor/WorldEditor"), {
  ssr: false,
  loading: () => <p className="p-4 text-stone-400">Loading the world editor…</p>,
});

// Robot examples carry a RobotSpec and a sandbox, loaded when picked (see robot/examples.ts).
const exampleById = (id: string) =>
  circuitExample(id) ?? ROBOT_EXAMPLE_LIST.find((e) => e.id === id);

const NEW_SKETCH = `void setup() {
  // runs once
}

void loop() {
  // runs over and over
}
`;

/** Below `lg` one of these fills the screen under the run bar; wider screens show them together. */
type Pane = "circuit" | "parts" | "code" | "output";

type Tab = "serial" | "plotter" | "problems" | "network";

/** The playground: a saved or example project in the workbench. */
export default function Playground() {
  // ?example=<id> (search results link to examples) picks the first example shown.
  const [query] = useState(() => new URLSearchParams(window.location.search));
  const wanted = query.get("example") ?? "";
  const [first] = useState(() => circuitExample(wanted) ?? EXAMPLES[0]!);
  const [exampleId, setExampleId] = useState(first.id);
  const example = exampleById(exampleId);
  const [store] = useState(() => createCanvasStore(structuredClone(first.project)));
  // Code is kept apart from the canvas store so circuit undo never reverts code edits.
  const [code, setCode] = useState(first.project.code);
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
    initialName: first.title,
    open(next) {
      setExampleId("");
      open(next);
    },
  });

  const pick = async (id: string, confirm = true) => {
    const next =
      id === "new"
        ? { ...emptyProject(), code: NEW_SKETCH }
        : id === "new-robot"
          ? await newRobotProject()
          : (circuitExample(id)?.project ?? (await loadRobotExample(id)));
    if (!next) return;
    if (
      confirm &&
      session.dirty &&
      !window.confirm("Replace your unsaved changes with this example?")
    )
      return;
    session.detach(
      next,
      id === "new" ? "Untitled project" : id === "new-robot" ? "My robot" : exampleById(id)!.title,
    );
    setExampleId(id);
  };
  // A robot example in the URL loads after the first render.
  const robotFirst = useRef(!circuitExample(wanted) && exampleById(wanted) ? wanted : "");
  useEffect(() => {
    const id = robotFirst.current;
    robotFirst.current = "";
    if (id) void pick(id, false);
  });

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
          <label htmlFor="example" className="text-stone-300 max-md:sr-only">
            Example
          </label>
          <select
            id="example"
            value={exampleId}
            onChange={(e) => void pick(e.target.value)}
            className="min-w-0 max-w-full max-md:basis-full rounded-md border border-stone-600 bg-stone-900 px-2 py-1 text-stone-100"
          >
            {exampleId === "" && <option value="">Choose an example…</option>}
            {EXAMPLES.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
            <optgroup label="Robots (3D sandbox)">
              {ROBOT_EXAMPLE_LIST.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}
                </option>
              ))}
            </optgroup>
            <option value="new">New sketch (empty board)</option>
            <option value="new-robot">New robot (build it in 3D)</option>
          </select>
        </>
      }
      info={example && <span className="text-stone-400 max-lg:hidden">{example.summary}</span>}
      initialView={query.get("view") === "sandbox" ? "sandbox" : undefined}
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
const WORKSPACE_TABS = [
  ["circuit", "Circuit"],
  ["robot", "Robot"],
  ["world", "World"],
  ["sandbox", "Sandbox"],
] as const;

export function Workbench({
  store,
  code,
  onCode,
  header,
  toolbar,
  info,
  ref,
  lockBoard,
  initialView = "circuit",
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
  /** Show the board without a selector (lessons are written and graded for their board). */
  lockBoard?: boolean;
  /** The tab shown first once a robot project is open (`?view=sandbox` from the simulator page). */
  initialView?: "circuit" | "sandbox";
}) {
  const ready = useWokwiElements();
  const project = useStore(store, (s) => s.project);
  const [compiling, setCompiling] = useState(false);
  const [problems, setProblems] = useState<CompileProblem[]>([]);
  const [compileError, setCompileError] = useState<string>();
  const [compileLog, setCompileLog] = useState("");
  const [tab, setTab] = useState<Tab>("serial");
  const [pane, setPane] = useState<Pane>("circuit");
  const showCircuit = useCallback(() => setPane("circuit"), []);
  const sandbox = robotOf(project);
  // Stable across renders: the transmitter restarts its 20 ms send loop when this changes.
  const receivers = useMemo(
    () => project.parts.filter((p) => p.type === "rc-receiver").map((p) => p.id),
    [project.parts],
  );
  const [view, setView] = useState<"circuit" | "robot" | "world" | "sandbox">(initialView);
  const shown = sandbox ? view : "circuit";
  const [circuitView, setCircuitView] = useState<"2d" | "3d">("2d");
  const editor = useRef<CodeEditorHandle>(null);
  const partsPanel = useRef<HTMLElement>(null);
  const codePanel = useRef<HTMLElement>(null);
  const outputPanel = useRef<HTMLDivElement>(null);
  // ESP32 boards need the esp32-sim service; list them only when the server has it.
  const [esp32, setEsp32] = useState(false);
  useEffect(() => {
    let live = true;
    void fetch("/api/esp32")
      .then((r) => r.json() as Promise<{ url: string | null }>)
      .then((b) => live && setEsp32(!!b.url))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const boards = BOARD_IDS.filter(
    (id) => esp32 || partDef(id).board!.engine !== "esp32" || id === project.board,
  );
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
  const selection = useStore(store, (s) => s.selection);
  const [partsHidden, setPartsHidden] = useCollapsed("parts");
  const [codeHidden, setCodeHidden] = useCollapsed("code");
  const [outputHidden, setOutputHidden] = useCollapsed("output");
  const warnings = useMemo(
    () => checkCircuit(project, sim.frame?.board),
    [project, sim.frame?.board],
  );

  const onPartInput = partInputs(store, sim.input);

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
      setPane("output");
      return;
    }
    await sim.start(result, { network: usesNetwork(code) });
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
      <PanelRail
        label="Parts"
        icon="⊞"
        badge={warnings.length || undefined}
        onOpen={() => setPartsHidden(false)}
        className={partsHidden ? "hidden lg:flex" : "hidden"}
      />
      <aside
        ref={partsPanel}
        aria-label="Parts"
        className={`flex shrink-0 flex-col gap-4 overflow-y-auto border-stone-800 p-3 max-lg:order-last max-lg:min-h-[50vh] max-lg:flex-1 max-lg:basis-0 lg:w-[var(--size,15rem)] lg:overflow-hidden ${partsHidden ? "lg:hidden" : ""} ${pane === "parts" ? "" : "max-lg:hidden"}`}
      >
        <div className="hidden items-center justify-between lg:flex">
          <h2 className="text-sm font-semibold text-stone-300">Parts</h2>
          <CollapseButton label="Parts" onClick={() => setPartsHidden(true)} />
        </div>
        {ready && <Palette store={store} onAdd={showCircuit} />}
        <div
          className={`flex shrink-0 flex-col gap-3 lg:mt-auto ${selection ? "max-lg:order-first" : ""}`}
        >
          <SidePanel title="Properties" openWhen={selection} testId="properties-panel">
            <PropertiesPanel
              store={store}
              onAction={sim.running ? (part, name) => sim.input(part, name, true) : undefined}
            />
          </SidePanel>
          <SidePanel
            title="Circuit check"
            badge={warnings.length || undefined}
            openWhen={warnings.length || undefined}
            testId="circuit-check"
          >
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
              <p className="text-sm text-stone-400">No problems found.</p>
            )}
          </SidePanel>
        </div>
      </aside>
      <Splitter
        target={partsPanel}
        storageKey="iotsprout:size:parts"
        label="Resize the parts panel"
        min={180}
        rest={520}
        className={partsHidden ? "hidden" : "hidden lg:block"}
        onCollapse={() => setPartsHidden(true)}
      />

      <main
        className={`flex min-h-0 min-w-0 flex-col ${pane === "parts" ? "lg:flex-1" : "flex-1"}`}
      >
        {header}
        <div className="flex flex-wrap items-center gap-3 border-b border-stone-800 px-4 py-2 text-sm">
          {toolbar}
          {lockBoard ? (
            <span className="text-stone-300" data-testid="board">
              Board: {partDef(project.board).label}
            </span>
          ) : (
            <>
              <label htmlFor="board" className="text-stone-300 max-md:sr-only">
                Board
              </label>
              <select
                id="board"
                value={project.board}
                disabled={busy}
                onChange={(e) => store.getState().setBoard(e.target.value as BoardId)}
                className="rounded-md border border-stone-600 bg-stone-900 px-2 py-1 text-stone-100 disabled:opacity-60"
              >
                {boards.map((b) => (
                  <option key={b} value={b}>
                    {partDef(b).label}
                  </option>
                ))}
              </select>
            </>
          )}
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
          {partDef(project.board).board!.engine === "esp32" && (
            <span className="text-amber-300" data-testid="esp32-realtime-note">
              ESP32 runs on a server, not in step with the 3D physics. For robots, drones and other
              fast control loops, use the Uno, Nano, Mega or Pico.
            </span>
          )}
        </div>
        <div
          role="group"
          aria-label="Show"
          className="grid grid-cols-4 gap-1 border-b border-stone-800 p-1 text-sm lg:hidden"
        >
          {(
            [
              ["circuit", sandbox ? "Workspace" : "Circuit", 0],
              ["parts", "Parts", warnings.length],
              ["code", "Code", 0],
              ["output", "Output", problems.length],
            ] as const
          ).map(([id, label, badge]) => (
            <button
              key={id}
              type="button"
              aria-pressed={pane === id}
              onClick={() => setPane(id)}
              className={`rounded-md py-2 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none ${pane === id ? "bg-stone-800 text-stone-50" : "text-stone-400 hover:text-stone-200"}`}
            >
              {label}
              {badge > 0 && (
                <span className="ml-1 rounded-full bg-sprout/20 px-1.5 text-xs text-signal">
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>

        <div
          className={`flex min-h-0 flex-1 flex-col xl:flex-row ${pane === "parts" ? "max-lg:hidden" : ""}`}
        >
          <div
            className={`flex min-h-[50vh] min-w-0 flex-1 flex-col xl:min-h-0 ${pane === "circuit" ? "" : "max-lg:hidden"}`}
          >
            {sandbox && (
              <div
                role="tablist"
                aria-label="Workspace"
                className="flex gap-1 border-b border-stone-800 px-2 pt-1 text-sm"
                onKeyDown={(e) => {
                  // The ARIA tabs pattern: arrows, Home and End move between tabs.
                  const ids = WORKSPACE_TABS.map(([id]) => id);
                  const i = ids.indexOf(shown);
                  const to =
                    e.key === "ArrowRight"
                      ? ids[(i + 1) % ids.length]
                      : e.key === "ArrowLeft"
                        ? ids[(i - 1 + ids.length) % ids.length]
                        : e.key === "Home"
                          ? ids[0]
                          : e.key === "End"
                            ? ids[ids.length - 1]
                            : undefined;
                  if (!to) return;
                  e.preventDefault();
                  setView(to);
                  document.getElementById(`view-${to}`)?.focus();
                }}
              >
                {WORKSPACE_TABS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`view-${id}`}
                    aria-selected={shown === id}
                    tabIndex={shown === id ? 0 : -1}
                    aria-controls={`view-panel-${id}`}
                    onClick={() => setView(id)}
                    className={`rounded-t-md px-3 py-1 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none ${shown === id ? "bg-stone-800 text-stone-100" : "text-stone-400 hover:text-stone-200"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <section
              aria-label="Circuit"
              id="view-panel-circuit"
              hidden={shown !== "circuit"}
              className="relative min-h-0 min-w-0 flex-1"
            >
              <div
                role="radiogroup"
                aria-label="Circuit view"
                className="absolute top-2 left-2 z-10 flex overflow-hidden rounded-md border border-stone-700 bg-stone-900/90 text-xs"
              >
                {(["2d", "3d"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={circuitView === v}
                    data-testid={`circuit-view-${v}`}
                    onClick={() => setCircuitView(v)}
                    className={`px-2.5 py-1 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none ${circuitView === v ? "bg-stone-700 text-stone-100" : "text-stone-400 hover:text-stone-200"}`}
                  >
                    {v.toUpperCase()}
                  </button>
                ))}
              </div>
              {selection && (
                <button
                  type="button"
                  onClick={() => setPane("parts")}
                  className="absolute top-2 right-2 z-10 rounded-md border border-stone-700 bg-stone-900/90 px-2.5 py-1 text-xs text-stone-100 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none lg:hidden"
                >
                  Properties
                </button>
              )}
              {!ready ? (
                <p className="p-4 text-stone-400">Loading parts…</p>
              ) : circuitView === "3d" ? (
                <Circuit3D
                  store={store}
                  running={sim.running}
                  live={sim.live}
                  onPartInput={onPartInput}
                />
              ) : (
                <Canvas
                  store={store}
                  running={sim.running}
                  live={sim.live}
                  onPartInput={onPartInput}
                />
              )}
            </section>
            {sandbox && shown === "robot" && (
              <section
                aria-label="Robot"
                id="view-panel-robot"
                className="@container flex min-h-0 min-w-0 flex-1 flex-col"
              >
                <RobotBuilder
                  robot={sandbox.robot}
                  circuit={project.parts}
                  onChange={(r) => store.getState().setSandbox("robot", r)}
                />
              </section>
            )}
            {sandbox && shown === "world" && (
              <section
                aria-label="World"
                id="view-panel-world"
                className="@container flex min-h-0 min-w-0 flex-1 flex-col"
              >
                <WorldEditor
                  world={sandbox.world}
                  onChange={(w) => store.getState().setSandbox("world", w)}
                />
              </section>
            )}
            {sandbox && shown === "sandbox" && (
              <section
                aria-label="Sandbox"
                id="view-panel-sandbox"
                className="flex min-h-0 min-w-0 flex-1 flex-col"
              >
                <SandboxView
                  run={sim.robot}
                  robot={sandbox.robot}
                  world={sandbox.world}
                  receivers={receivers}
                  sendInput={sim.input}
                  cloning={code.includes('"drive/cmd"')}
                  running={sim.running}
                  code={code}
                />
              </section>
            )}
          </div>

          <Splitter
            target={codePanel}
            storageKey="iotsprout:size:code"
            label="Resize the code panel"
            invert
            min={280}
            rest={240}
            className={codeHidden ? "hidden" : "hidden xl:block"}
            onCollapse={() => setCodeHidden(true)}
          />
          <PanelRail
            label="Code"
            icon="</>"
            side="right"
            badge={problems.length || undefined}
            onOpen={() => setCodeHidden(false)}
            className={codeHidden ? "hidden xl:flex" : "hidden"}
          />
          <section
            ref={codePanel}
            aria-label="Code"
            className={`flex min-h-0 shrink-0 flex-col border-stone-800 max-lg:min-h-[50vh] max-lg:flex-1 lg:border-t xl:w-[var(--size,44%)] xl:border-t-0 ${codeHidden ? "xl:hidden" : ""} ${pane === "code" || pane === "output" ? "" : "max-lg:hidden"}`}
          >
            <div className="hidden items-center justify-between border-b border-stone-800 px-3 py-1 text-xs text-stone-400 xl:flex">
              <span className="font-semibold text-stone-300">Code</span>
              <CollapseButton label="Code" side="right" onClick={() => setCodeHidden(true)} />
            </div>
            <div
              className={`min-h-0 max-lg:flex-1 lg:h-[45vh] xl:h-auto xl:flex-1 ${pane === "code" ? "" : "max-lg:hidden"}`}
            >
              <CodeEditor value={code} onChange={onCode} problems={problems} ref={editor} />
            </div>
            <Splitter
              target={outputPanel}
              storageKey="iotsprout:size:output"
              label="Resize the output panel"
              axis="y"
              invert
              min={120}
              rest={120}
              className={outputHidden ? "hidden" : "hidden xl:block"}
              onCollapse={() => setOutputHidden(true)}
            />
            <div
              ref={outputPanel}
              className={`flex min-h-0 flex-col border-stone-800 max-lg:flex-1 lg:border-t xl:border-t-0 ${outputHidden ? "lg:h-72 xl:h-auto" : "lg:h-72 xl:h-[var(--size,40%)]"} ${pane === "output" ? "" : "max-lg:hidden"}`}
            >
              <div className="flex items-center gap-1 px-2 pt-2 text-sm">
                <div
                  role="tablist"
                  aria-label="Output"
                  className="flex min-w-0 flex-1 gap-1 overflow-x-auto whitespace-nowrap"
                >
                  {(
                    [
                      ["serial", "Serial", "Serial monitor"],
                      ["plotter", "Plotter", "Serial plotter"],
                      ["problems", `Problems${problems.length ? ` (${problems.length})` : ""}`, ""],
                      ["network", "Network", ""],
                    ] as const
                  ).map(([id, label, full]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      id={`tab-${id}`}
                      aria-selected={tab === id}
                      aria-controls={`panel-${id}`}
                      aria-label={full || undefined}
                      title={full || undefined}
                      onClick={() => {
                        setTab(id);
                        setOutputHidden(false);
                      }}
                      className={`shrink-0 rounded-t-md px-2.5 py-1 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none ${tab === id ? "bg-stone-800 text-stone-100" : "text-stone-400 hover:text-stone-200"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="hidden xl:inline">
                  {outputHidden ? (
                    <button
                      type="button"
                      onClick={() => setOutputHidden(false)}
                      aria-label="Show output"
                      title="Show output"
                      className="rounded px-1.5 text-stone-400 hover:bg-stone-800 hover:text-stone-100 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
                    >
                      <span aria-hidden>▴</span>
                    </button>
                  ) : (
                    <CollapseButton
                      label="output"
                      side="down"
                      onClick={() => setOutputHidden(true)}
                    />
                  )}
                </span>
              </div>
              <div
                role="tabpanel"
                id={`panel-${tab}`}
                aria-labelledby={`tab-${tab}`}
                className={`min-h-0 flex-1 bg-stone-800/40 p-2 ${outputHidden ? "xl:hidden" : ""}`}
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
                {tab === "network" && <NetworkPanel />}
                {tab === "problems" && (
                  <Problems
                    problems={problems}
                    message={compileError}
                    log={compileLog}
                    onPick={(p) => {
                      flushSync(() => setPane("code")); // the editor must be on screen to scroll
                      editor.current?.reveal(p.line, p.column);
                    }}
                  />
                )}
              </div>
            </div>
          </section>
        </div>
      </main>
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

/**
 * A sidebar section the learner can fold away. It opens again by itself when `openWhen`
 * changes to something new (a part is selected, a new circuit warning appears), so folding
 * it never hides something the learner just asked for.
 */
function SidePanel({
  title,
  badge,
  openWhen,
  testId,
  children,
}: {
  title: string;
  badge?: number;
  openWhen?: unknown;
  testId: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const [seen, setSeen] = useState(openWhen);
  // Adjusting state during render when a prop changes (React's documented pattern).
  if (openWhen !== seen) {
    setSeen(openWhen);
    if (openWhen) setOpen(true);
  }
  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      data-testid={testId}
      className="group flex flex-col border-t border-stone-800 pt-3 text-sm"
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-sm font-semibold text-stone-100 select-none focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        <span
          aria-hidden
          className="text-xs text-stone-400 transition-transform group-open:rotate-90"
        >
          ▶
        </span>
        {title}
        {badge !== undefined && (
          <span className="rounded-full bg-sprout/20 px-1.5 text-xs text-signal">{badge}</span>
        )}
      </summary>
      <div className="mt-2 max-h-[35vh] overflow-y-auto pr-1">{children}</div>
    </details>
  );
}
