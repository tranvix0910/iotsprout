"use client";
import { Editor, loader } from "@monaco-editor/react";
import type { editor } from "monaco-editor/editor/editor.api.js";
import { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Monaco } from "./monaco";
import { toMarkers, type CompileProblem } from "./problems";

/** Loads the editor code on first use, so it stays out of the first page bundle. */
let monacoPromise: Promise<Monaco> | undefined;
function loadMonaco(): Promise<Monaco> {
  monacoPromise ??= import("./monaco").then(({ setupMonaco }) => {
    const monaco = setupMonaco();
    loader.config({ monaco });
    return monaco;
  });
  return monacoPromise;
}

export interface CodeEditorHandle {
  /** Moves the cursor to a line and column and focuses the editor. */
  reveal(line: number, column: number): void;
}

/** Monaco editor for an Arduino sketch, with compiler problems shown as squiggles. */
export function CodeEditor({
  value,
  onChange,
  problems = [],
  ref,
}: {
  value: string;
  onChange(value: string): void;
  problems?: CompileProblem[];
  ref?: React.Ref<CodeEditorHandle>;
}) {
  const [monaco, setMonaco] = useState<Monaco>();
  const ed = useRef<editor.IStandaloneCodeEditor>(null);
  // Problems belong to the code that was compiled; they are cleared as soon as it is edited.
  const compiled = useRef(value);

  useEffect(() => {
    let live = true;
    void loadMonaco().then((m) => live && setMonaco(m));
    return () => {
      live = false;
      // Also runs when Next hides the page: <Editor> disposes its editor then, but would use it
      // again when the page is shown, so it must be mounted anew.
      ed.current = null;
      setMonaco(undefined);
    };
  }, []);

  useEffect(() => {
    compiled.current = ed.current?.getValue() ?? value;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when new problems arrive
  }, [problems]);

  useEffect(() => {
    const model = ed.current?.getModel();
    if (!monaco || !model) return;
    const markers = toMarkers(problems, model.getValue()).map((m) => ({
      ...m,
      severity:
        m.severity === "error" ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
    }));
    monaco.editor.setModelMarkers(model, "compiler", markers);
  }, [monaco, problems]);

  useImperativeHandle(ref, () => ({
    reveal(line, column) {
      const e = ed.current;
      if (!e) return;
      e.setPosition({ lineNumber: line, column });
      e.revealLineInCenter(line);
      e.focus();
    },
  }));

  if (!monaco) return <EditorLoading />;
  return (
    <div data-testid="code-editor" className="h-full min-h-0">
      <Editor
        value={value}
        language="arduino"
        path="sketch.ino"
        theme="iotsprout"
        loading={<EditorLoading />}
        onChange={(v) => {
          const text = v ?? "";
          if (text !== compiled.current && monaco && ed.current?.getModel())
            monaco.editor.setModelMarkers(ed.current.getModel()!, "compiler", []);
          onChange(text);
        }}
        onMount={(e) => {
          ed.current = e;
        }}
        options={{
          fontFamily: "var(--font-mono-family), monospace",
          fontSize: 14,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          automaticLayout: true,
          tabSize: 2,
          ariaLabel: "Sketch code",
          fixedOverflowWidgets: true,
        }}
      />
    </div>
  );
}

function EditorLoading() {
  return <p className="p-4 text-sm text-stone-400">Loading the code editor…</p>;
}
