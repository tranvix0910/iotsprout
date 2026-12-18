import {
  partDef,
  type BoardId,
  type Part,
  type PinRef,
  type Project,
  type Wire,
} from "@iotsprout/circuit";
import { createStore } from "zustand/vanilla";
import type { Point } from "./geometry";

export type Selection = { kind: "part" | "wire"; id: string } | null;
type PropValue = Part["props"][string];

/** Undo history is capped so a long session does not keep every edit in memory. */
const HISTORY_LIMIT = 200;

export interface CanvasState {
  project: Project;
  selection: Selection;
  past: Project[];
  future: Project[];
  /** Key of the last recorded edit; edits with the same key share one undo step. */
  lastKey: string | undefined;

  select(selection: Selection): void;
  /** Replace the whole project, e.g. when loading an example. Clears history. */
  load(project: Project): void;
  addPart(type: string, x: number, y: number): string;
  /**
   * Switch the project to another board: the board part changes type in place (same id and
   * position) and wires to header pins the new board does not have are removed.
   */
  setBoard(board: BoardId): void;
  /** Pass the same `gesture` for every step of one drag so it undoes in one step. */
  movePart(id: string, x: number, y: number, gesture?: string): void;
  rotatePart(id: string): void;
  deletePart(id: string): void;
  /** `history: false` for live input (pressing a button while running). */
  setProp(id: string, key: string, value: PropValue, opts?: { history?: boolean }): void;
  addWire(from: PinRef, to: PinRef, points?: Point[]): string | undefined;
  setWireColor(id: string, color: string): void;
  /** Pass the same `gesture` for every step of one drag so it undoes in one step. */
  setWirePoints(id: string, points: Point[], gesture?: string): void;
  deleteWire(id: string): void;
  deleteSelection(): void;
  /**
   * Replace the robot or the sandbox a robot project stores next to its circuit (the Robot
   * Builder and World Editor). Pass the same `gesture` for every step of one drag.
   */
  setSandbox(key: "robot" | "world", value: unknown, gesture?: string): void;
  undo(): void;
  redo(): void;
}

export function emptyProject(): Project {
  return {
    version: 1,
    board: "arduino-uno",
    parts: [{ id: "uno", type: "arduino-uno", x: 60, y: 60, rotation: 0, props: {} }],
    wires: [],
    code: "",
  };
}

/** Smallest free id like "led1", "led2". */
export function nextId(prefix: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

const idPrefix = (type: string) => type.replace(/-/g, "");
const samePin = (a: PinRef, b: PinRef) => a.part === b.part && a.pin === b.pin;

export function createCanvasStore(initial: Project = emptyProject()) {
  return createStore<CanvasState>()((set, get) => {
    /** Apply an edit and record the previous project for undo. */
    const edit = (change: (p: Project) => Project, key?: string) => {
      const { project, past, lastKey } = get();
      const next = change(project);
      if (next === project) return;
      const merge = key !== undefined && key === lastKey;
      set({
        project: next,
        past: merge ? past : [...past, project].slice(-HISTORY_LIMIT),
        future: [],
        lastKey: key,
      });
    };
    /** After undo/redo the selected part or wire may no longer exist. */
    const dropStaleSelection = () => {
      const { selection, project } = get();
      if (!selection) return;
      const list = selection.kind === "part" ? project.parts : project.wires;
      if (!list.some((x) => x.id === selection.id)) set({ selection: null });
    };
    /** Returns the same project when nothing changed, so no undo step is recorded. */
    const mapPart = (id: string, fn: (p: Part) => Part) => (p: Project) => {
      const parts = p.parts.map((x) => (x.id === id ? fn(x) : x));
      return parts.some((x, i) => x !== p.parts[i]) ? { ...p, parts } : p;
    };

    return {
      project: initial,
      selection: null,
      past: [],
      future: [],
      lastKey: undefined,

      select: (selection) => set({ selection }),

      load: (project) =>
        set({ project, past: [], future: [], selection: null, lastKey: undefined }),

      addPart(type, x, y) {
        const def = partDef(type);
        const id = nextId(
          idPrefix(type),
          get().project.parts.map((p) => p.id),
        );
        const part: Part = { id, type, x, y, rotation: 0, props: { ...def.defaults } };
        edit((p) => ({ ...p, parts: [...p.parts, part] }));
        set({ selection: { kind: "part", id } });
        return id;
      },

      setBoard: (board) =>
        edit((p) => {
          if (p.board === board) return p;
          const old = p.parts.find((x) => partDef(x.type).board);
          const pins = new Set(partDef(board).pins.map((x) => x.name));
          const keeps = (ref: PinRef) => ref.part !== old?.id || pins.has(ref.pin);
          const part: Part = old
            ? { ...old, type: board, props: {} }
            : { id: "uno", type: board, x: 60, y: 60, rotation: 0, props: {} };
          return {
            ...p,
            board,
            parts: old ? p.parts.map((x) => (x === old ? part : x)) : [part, ...p.parts],
            wires: p.wires.filter((w) => keeps(w.from) && keeps(w.to)),
          };
        }),

      movePart: (id, x, y, gesture) =>
        edit(
          mapPart(id, (part) => (part.x === x && part.y === y ? part : { ...part, x, y })),
          gesture && `move:${id}:${gesture}`,
        ),

      rotatePart: (id) =>
        edit(
          mapPart(id, (part) => ({
            ...part,
            rotation: ((part.rotation + 90) % 360) as Part["rotation"],
          })),
        ),

      deletePart(id) {
        // The board is the circuit's anchor; it cannot be removed.
        edit((p) =>
          p.parts.some((x) => x.id === id && !partDef(x.type).board)
            ? {
                ...p,
                parts: p.parts.filter((x) => x.id !== id),
                wires: p.wires.filter((w) => w.from.part !== id && w.to.part !== id),
              }
            : p,
        );
        if (get().selection?.id === id) set({ selection: null });
      },

      setProp(id, key, value, opts) {
        const change = mapPart(id, (part) =>
          part.props[key] === value ? part : { ...part, props: { ...part.props, [key]: value } },
        );
        if (opts?.history === false) {
          const project = change(get().project);
          if (project !== get().project) set({ project });
        } else edit(change, `prop:${id}:${key}`);
      },

      addWire(from, to, points = []) {
        const { project } = get();
        if (samePin(from, to)) return undefined;
        const exists = project.wires.some(
          (w) =>
            (samePin(w.from, from) && samePin(w.to, to)) ||
            (samePin(w.from, to) && samePin(w.to, from)),
        );
        if (exists) return undefined;
        const id = nextId(
          "w",
          project.wires.map((w) => w.id),
        );
        const wire: Wire = { id, from, to, color: "green", points };
        edit((p) => ({ ...p, wires: [...p.wires, wire] }));
        set({ selection: { kind: "wire", id } });
        return id;
      },

      setWireColor: (id, color) =>
        edit((p) =>
          p.wires.some((w) => w.id === id && w.color !== color)
            ? { ...p, wires: p.wires.map((w) => (w.id === id ? { ...w, color } : w)) }
            : p,
        ),

      setWirePoints: (id, points, gesture) =>
        edit(
          (p) =>
            p.wires.some((w) => w.id === id)
              ? { ...p, wires: p.wires.map((w) => (w.id === id ? { ...w, points } : w)) }
              : p,
          gesture && `wire:${id}:${gesture}`,
        ),

      deleteWire(id) {
        edit((p) =>
          p.wires.some((w) => w.id === id)
            ? { ...p, wires: p.wires.filter((w) => w.id !== id) }
            : p,
        );
        if (get().selection?.id === id) set({ selection: null });
      },

      deleteSelection() {
        const s = get().selection;
        if (s?.kind === "part") get().deletePart(s.id);
        else if (s?.kind === "wire") get().deleteWire(s.id);
      },

      setSandbox: (key, value, gesture) =>
        edit((p) => ({ ...p, [key]: value }), gesture && `${key}:${gesture}`),

      undo() {
        const { past, project, future } = get();
        const prev = past.at(-1);
        if (!prev) return;
        set({
          project: prev,
          past: past.slice(0, -1),
          future: [project, ...future],
          lastKey: undefined,
        });
        dropStaleSelection();
      },

      redo() {
        const { past, project, future } = get();
        const next = future[0];
        if (!next) return;
        set({
          project: next,
          past: [...past, project],
          future: future.slice(1),
          lastKey: undefined,
        });
        dropStaleSelection();
      },
    };
  });
}

export type CanvasStore = ReturnType<typeof createCanvasStore>;
