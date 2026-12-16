/** monaco-editor ships no types for its language grammar modules. */
declare module "monaco-editor/languages/definitions/cpp/cpp.js" {
  import type { languages } from "monaco-editor/editor/editor.api.js";
  export const conf: languages.LanguageConfiguration;
  export const language: languages.IMonarchLanguage & {
    tokenizer: Record<string, languages.IMonarchLanguageRule[]>;
  };
}
