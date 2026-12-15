import type { Part, Project } from "./schema";

/** Build a project from short wire specs like "uno:13 r1:1". Test-only helper. */
export function circuit(
  parts: (Omit<Part, "x" | "y" | "rotation" | "props"> & Partial<Part>)[],
  wires: string[],
  board: Project["board"] = "arduino-uno",
): Project {
  // The board part keeps the id "uno" for every board so wire specs read the same.
  return {
    version: 1,
    board,
    code: "",
    parts: [{ id: "uno", type: board }, ...parts].map(
      (p) => ({ x: 0, y: 0, rotation: 0, props: {}, ...p }) as Part,
    ),
    wires: wires.map((spec, i) => {
      const [from, to] = spec.split(" ").map((e) => {
        const [part = "", pin = ""] = e.split(/:(.*)/s);
        return { part, pin };
      });
      return { id: `w${i}`, from: from!, to: to!, color: "green", points: [] };
    }),
  };
}

/** Blink with a current-limiting resistor: D13 → 220 Ω → LED → GND. */
export const blinkCircuit = () =>
  circuit(
    [
      { id: "r1", type: "resistor", props: { resistance: 220 } },
      { id: "led1", type: "led" },
    ],
    ["uno:13 r1:1", "r1:2 led1:A", "led1:C uno:GND.1"],
  );
