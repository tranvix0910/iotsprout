import { describe, expect, it } from "vitest";
import { DiagramError, lessonDiagrams, parseDiagram } from "./blocks";

describe("block diagrams", () => {
  it("parses a cascaded loop with sums and feedback", () => {
    const d = parseDiagram(`
title Cascaded control
row in:io:"want angle" -> s1:sum -> kp:"ANGLE_KP" -> s2:sum -> drone:plant:"drone"
back drone -> s1 "angle"
back drone -> s2 "rate"
`);
    expect(d.title).toBe("Cascaded control");
    expect(d.nodes.map((n) => [n.id, n.kind, n.col])).toEqual([
      ["in", "io", 0],
      ["s1", "sum", 1],
      ["kp", "block", 2],
      ["s2", "sum", 3],
      ["drone", "plant", 4],
    ]);
    expect(d.nodes[1]!.label).toBe("");
    expect(d.edges.filter((e) => e.back).map((e) => e.sign)).toEqual(["-", "-"]);
    expect(d.edges.find((e) => e.from === "in")!.sign).toBe("+");
  });

  it("places nodes by column on later rows", () => {
    const d = parseDiagram(`row a -> b -> c\nrow x:"X"@2`);
    expect(d.nodes.find((n) => n.id === "x")).toMatchObject({ row: 1, col: 2, label: "X" });
    expect(d.rows).toBe(2);
    expect(d.cols).toBe(3);
  });

  it("rejects mistakes with a clear message", () => {
    expect(() => parseDiagram(`row a -> b\nedge a -> nope`)).toThrow(/no node "nope"/);
    expect(() => parseDiagram(`row a -> a`)).toThrow(/twice/);
    expect(() => parseDiagram(`row a ->`)).toThrow(/ends with an arrow/);
    expect(() => parseDiagram(`row a:bogus`)).toThrow(/unknown kind/);
    expect(() => parseDiagram(`draw a`)).toThrow(DiagramError);
  });

  it("finds every ```blocks block in a lesson", () => {
    const md = "text\n\n```blocks\nrow a -> b\n```\n\nmore\n\n```blocks\nrow c\n```\n";
    expect(lessonDiagrams(md)).toHaveLength(2);
    expect(() => lessonDiagrams("```blocks\nrow a -> \n```")).toThrow(/block diagram 1/);
  });
});
