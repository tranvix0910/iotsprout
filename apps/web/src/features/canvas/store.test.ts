import { describe, expect, it } from "vitest";
import { createCanvasStore, emptyProject, nextId } from "./store";

const setup = () => {
  const store = createCanvasStore();
  return { store, s: () => store.getState() };
};

describe("canvas store", () => {
  it("places parts with their default props and unique ids", () => {
    const { s } = setup();
    const a = s().addPart("led", 100, 100);
    const b = s().addPart("led", 200, 100);
    expect([a, b]).toEqual(["led1", "led2"]);
    expect(s().project.parts.find((p) => p.id === a)?.props).toEqual({ color: "red" });
    expect(s().selection).toEqual({ kind: "part", id: b });
  });

  it("undoes and redoes place, move, rotate, delete and wire actions", () => {
    const { s } = setup();
    const snapshots = [s().project];
    const led = s().addPart("led", 100, 100);
    snapshots.push(s().project);
    s().movePart(led, 120, 140);
    snapshots.push(s().project);
    s().rotatePart(led);
    snapshots.push(s().project);
    s().addWire({ part: "uno", pin: "13" }, { part: led, pin: "A" });
    snapshots.push(s().project);
    s().deletePart(led);
    snapshots.push(s().project);
    expect(s().project.wires).toEqual([]); // deleting a part removes its wires

    for (let i = snapshots.length - 2; i >= 0; i--) {
      s().undo();
      expect(s().project).toBe(snapshots[i]);
    }
    s().undo(); // nothing left: no-op
    expect(s().project).toBe(snapshots[0]);
    for (let i = 1; i < snapshots.length; i++) {
      s().redo();
      expect(s().project).toBe(snapshots[i]);
    }
  });

  it("records one undo step per drag gesture", () => {
    const { s } = setup();
    const led = s().addPart("led", 0, 0);
    for (let x = 10; x <= 50; x += 10) s().movePart(led, x, 0, "drag1");
    s().undo();
    expect(s().project.parts.find((p) => p.id === led)).toMatchObject({ x: 0, y: 0 });
  });

  it("clears redo after a new edit and drops a selection that undo removed", () => {
    const { s } = setup();
    const led = s().addPart("led", 0, 0);
    s().undo();
    expect(s().selection).toBeNull();
    s().redo();
    expect(s().project.parts.some((p) => p.id === led)).toBe(true);
    s().undo();
    s().addPart("resistor", 0, 0);
    expect(s().future).toEqual([]);
  });

  it("rejects duplicate and self wires and edits wire colour", () => {
    const { s } = setup();
    const led = s().addPart("led", 0, 0);
    const w = s().addWire({ part: "uno", pin: "13" }, { part: led, pin: "A" });
    expect(w).toBe("w1");
    expect(s().addWire({ part: led, pin: "A" }, { part: "uno", pin: "13" })).toBeUndefined();
    expect(s().addWire({ part: led, pin: "A" }, { part: led, pin: "A" })).toBeUndefined();
    s().setWireColor(w!, "red");
    expect(s().project.wires[0]?.color).toBe("red");
    s().deleteSelection();
    expect(s().project.wires).toEqual([]);
    s().undo();
    s().undo();
    expect(s().project.wires[0]?.color).toBe("green");
  });

  it("saves prop edits, and live input skips history", () => {
    const { s } = setup();
    const r = s().addPart("resistor", 0, 0);
    s().setProp(r, "resistance", 330);
    s().setProp(r, "resistance", 1000); // same field: merged into one step
    expect(s().project.parts.find((p) => p.id === r)?.props.resistance).toBe(1000);
    const before = s().past.length;
    s().setProp(r, "pressed", true, { history: false });
    expect(s().past.length).toBe(before);
    s().undo();
    expect(s().project.parts.find((p) => p.id === r)?.props.resistance).toBe(220);
  });

  it("records nothing for a click that does not move the part", () => {
    const { s } = setup();
    const led = s().addPart("led", 10, 10);
    const before = s().past.length;
    s().movePart(led, 10, 10, "click");
    s().setProp(led, "color", "red");
    expect(s().past.length).toBe(before);
  });

  it("never deletes the board", () => {
    const { s } = setup();
    s().select({ kind: "part", id: "uno" });
    s().deleteSelection();
    expect(s().project.parts.map((p) => p.id)).toEqual(["uno"]);
    expect(s().past).toEqual([]);
  });

  it("switches the board, keeping wires to pins the new board has, in one undo step", () => {
    const { s } = setup();
    const led = s().addPart("led", 300, 100);
    s().addWire({ part: "uno", pin: "13" }, { part: led, pin: "A" });
    s().addWire({ part: "uno", pin: "GND.1" }, { part: led, pin: "C" });
    s().setBoard("arduino-leonardo");
    expect(s().project.board).toBe("arduino-leonardo");
    expect(s().project.parts[0]).toMatchObject({ id: "uno", type: "arduino-leonardo" });
    expect(s().project.wires).toHaveLength(2); // same header names as the Uno
    s().setBoard("esp32-devkit-v1");
    // The DevKit has GND.1 but no pin "13" (it names pins D13, D2, ...)
    expect(s().project.wires.map((w) => w.from.pin)).toEqual(["GND.1"]);
    s().select({ kind: "part", id: "uno" });
    s().deleteSelection();
    expect(s().project.parts).toHaveLength(2); // a board is never deleted
    s().undo();
    expect(s().project.board).toBe("arduino-leonardo");
    expect(s().project.wires).toHaveLength(2);
  });

  it("caps the history", () => {
    const { s } = setup();
    const led = s().addPart("led", 0, 0);
    for (let i = 0; i < 300; i++) s().movePart(led, i, 0);
    expect(s().past.length).toBe(200);
  });

  it("nextId picks the smallest free number", () => {
    expect(nextId("led", ["led1", "led3"])).toBe("led2");
  });
});

describe("board picker", () => {
  it("swaps the board part in place, drops wires to missing pins, and undoes in one step", () => {
    const s = createCanvasStore(emptyProject());
    const led = s.getState().addPart("led", 300, 40);
    s.getState().addWire({ part: "uno", pin: "13" }, { part: led, pin: "A" });
    s.getState().addWire({ part: "uno", pin: "A5" }, { part: led, pin: "C" });
    s.getState().setBoard("arduino-mega");
    let p = s.getState().project;
    expect(p.board).toBe("arduino-mega");
    expect(p.parts[0]).toMatchObject({ id: "uno", type: "arduino-mega", x: 60, y: 60 });
    expect(p.wires).toHaveLength(2); // the Mega has 13 and A5 too
    s.getState().setBoard("nano-rp2040-connect");
    p = s.getState().project;
    expect(p.wires).toHaveLength(1); // its header names D13, not 13; A5 stays
    expect(p.wires[0]!.from).toEqual({ part: "uno", pin: "A5" });
    s.getState().deletePart("uno");
    expect(s.getState().project.parts).toHaveLength(2); // a board is never deleted
    s.getState().undo();
    expect(s.getState().project.board).toBe("arduino-mega");
  });
});
