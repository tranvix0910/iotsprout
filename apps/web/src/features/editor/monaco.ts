/**
 * Loads Monaco from the installed package (never a CDN) with only what the sketch editor
 * needs: the core editor, C++ highlighting, autocomplete, hovers and error markers. This
 * module is imported dynamically, so none of it is in the first page bundle.
 */
import * as monaco from "monaco-editor/editor/editor.api.js";
import "monaco-editor/languages/definitions/cpp/register.js";
import "monaco-editor/features/bracketMatching/register.js";
import "monaco-editor/features/clipboard/register.js";
import "monaco-editor/features/comment/register.js";
import "monaco-editor/features/contextmenu/register.js";
import "monaco-editor/features/cursorUndo/register.js";
import "monaco-editor/features/find/register.js";
import "monaco-editor/features/folding/register.js";
import "monaco-editor/features/gotoError/register.js";
import "monaco-editor/features/hover/register.js";
import "monaco-editor/features/indentation/register.js";
import "monaco-editor/features/linesOperations/register.js";
import "monaco-editor/features/multicursor/register.js";
import "monaco-editor/features/parameterHints/register.js";
import "monaco-editor/features/snippet/register.js";
import "monaco-editor/features/suggest/register.js";
import "monaco-editor/features/wordHighlighter/register.js";
import "monaco-editor/features/wordOperations/register.js";
import "monaco-editor/editor/contrib/suggest/browser/suggestController.js";
import "monaco-editor/features/codicon/register.js";
import { ARDUINO_WORDS, completionsFor } from "./arduino";

export type Monaco = typeof monaco;

/** Monaco's language id for sketches: C++ plus Arduino names. */
export const ARDUINO_LANGUAGE = "arduino";

let ready = false;

export function setupMonaco(): Monaco {
  if (ready) return monaco;
  ready = true;

  self.MonacoEnvironment = {
    getWorker: () =>
      new Worker(new URL("./editor.worker.ts", import.meta.url), {
        type: "module",
        name: "monaco-editor",
      }),
  };

  monaco.languages.register({ id: ARDUINO_LANGUAGE, extensions: [".ino"], aliases: ["Arduino"] });
  // Reuse the C++ grammar and add rules for Arduino functions, constants and types.
  monaco.languages.setMonarchTokensProvider(
    ARDUINO_LANGUAGE,
    import("monaco-editor/languages/definitions/cpp/cpp.js").then(({ language }) => {
      const root = language.tokenizer.root ?? [];
      return {
        ...language,
        ...ARDUINO_WORDS,
        tokenPostfix: ".arduino",
        tokenizer: {
          ...language.tokenizer,
          root: [
            [
              /[a-zA-Z_]\w*/,
              {
                cases: {
                  "@functions": "support.function",
                  "@constants": "constant",
                  "@types": "type",
                  "@keywords": { token: "keyword.$0" },
                  "@default": "identifier",
                },
              },
            ],
            ...root,
          ],
        },
      };
    }),
  );
  void import("monaco-editor/languages/definitions/cpp/cpp.js").then(({ conf }) =>
    monaco.languages.setLanguageConfiguration(ARDUINO_LANGUAGE, conf),
  );

  const kinds = {
    function: monaco.languages.CompletionItemKind.Function,
    constant: monaco.languages.CompletionItemKind.Constant,
    type: monaco.languages.CompletionItemKind.Struct,
    class: monaco.languages.CompletionItemKind.Class,
  };
  monaco.languages.registerCompletionItemProvider(ARDUINO_LANGUAGE, {
    triggerCharacters: ["."],
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = new monaco.Range(
        position.lineNumber,
        word.startColumn,
        position.lineNumber,
        word.endColumn,
      );
      const prefix = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
      return {
        suggestions: completionsFor(prefix).map((e) => ({
          label: e.label,
          kind: kinds[e.kind],
          detail: e.detail,
          documentation: e.doc,
          insertText: e.insert ?? e.label,
          insertTextRules: e.insert
            ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
            : undefined,
          range,
        })),
      };
    },
  });

  monaco.editor.defineTheme("iotsprout", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "support.function", foreground: "FBBF24" },
      { token: "constant", foreground: "FDE68A" },
      { token: "type", foreground: "7DD3FC" },
      // vs-dark's comment green is 4.4:1 on this background; this one is 5.2:1 (WCAG AA).
      { token: "comment", foreground: "6A9955" },
    ],
    colors: {
      "editor.background": "#1C1917",
      // The line number after a final newline; vs-dark's is 1.8:1 here.
      "editorLineNumber.dimmedForeground": "#8A837E",
    },
  });
  return monaco;
}
