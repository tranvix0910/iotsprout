/** A compiler diagnostic as services/compiler returns it in `errors[]`. */
export interface CompileProblem {
  file: string;
  line: number;
  column: number;
  severity: "error" | "warning" | string;
  message: string;
}

export interface Marker {
  severity: "error" | "warning";
  message: string;
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
}

/**
 * Editor markers for the sketch's own diagnostics. Problems in library or core files point at
 * lines the learner cannot see, so they are left to the problems list. A marker covers the word
 * at the reported column (to the end of the line when the column is past it).
 */
export function toMarkers(problems: CompileProblem[], code: string): Marker[] {
  const lines = code.split("\n");
  return problems
    .filter((p) => p.file === "sketch.ino" && p.line >= 1 && p.line <= lines.length)
    .map((p) => {
      const text = lines[p.line - 1] ?? "";
      const start = Math.min(Math.max(1, p.column), text.length + 1);
      const word = /^\w+/.exec(text.slice(start - 1))?.[0].length ?? 0;
      const end = word ? start + word : Math.max(start + 1, text.length + 1);
      return {
        severity: p.severity === "warning" ? "warning" : "error",
        message: p.message,
        startLineNumber: p.line,
        startColumn: start,
        endLineNumber: p.line,
        endColumn: end,
      };
    });
}
