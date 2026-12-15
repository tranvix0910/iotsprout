import { describe, expect, it } from "vitest";
import { emptyProject } from "../canvas/store";
import { clearDraft, draftKey, loadDraft, saveDraft, snapshot } from "./draft";

const memory = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

describe("drafts", () => {
  it("survives a save and load, keyed per project", () => {
    const s = memory();
    const project = { ...emptyProject(), code: "// hi" };
    expect(saveDraft(s, draftKey("abc"), { name: "Blink", project })).toBe(true);
    expect(loadDraft(s, draftKey("abc"))).toMatchObject({ name: "Blink", project });
    expect(loadDraft(s, draftKey(undefined))).toBeUndefined();
    clearDraft(s, draftKey("abc"));
    expect(s.m.size).toBe(0);
  });

  it("drops a corrupt or invalid draft", () => {
    const s = memory();
    s.setItem("k1", "{not json");
    s.setItem("k2", JSON.stringify({ name: "x", project: { version: 2 } }));
    expect(loadDraft(s, "k1")).toBeUndefined();
    expect(loadDraft(s, "k2")).toBeUndefined();
    expect(s.m.has("k2")).toBe(false);
  });

  it("reports a full storage instead of throwing", () => {
    const s = {
      ...memory(),
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(saveDraft(s, "k", { name: "x", project: emptyProject() })).toBe(false);
  });

  it("snapshots change with the name or the project", () => {
    const p = emptyProject();
    expect(snapshot("a", p)).toBe(snapshot("a", structuredClone(p)));
    expect(snapshot("a", p)).not.toBe(snapshot("b", p));
    expect(snapshot("a", p)).not.toBe(snapshot("a", { ...p, code: "x" }));
  });
});
