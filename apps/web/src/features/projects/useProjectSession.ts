"use client";
import type { Project } from "@iotsprout/circuit";
import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import type { CanvasStore } from "../canvas/store";
import { clearDraft, draftKey, loadDraft, saveDraft, snapshot } from "./draft";

export type Account = "loading" | "off" | "signed-out" | "signed-in";

interface ServerProject {
  id: string;
  name: string;
  isPublic: boolean;
  owned: boolean;
  data: Project;
}

export interface ProjectSession {
  account: Account;
  id: string | undefined;
  name: string;
  setName(name: string): void;
  owned: boolean;
  isPublic: boolean;
  dirty: boolean;
  busy: boolean;
  /** Last outcome, shown next to the controls. */
  message: { text: string; tone: "info" | "error" } | undefined;
  /** Problems from the last import, one per line. */
  issues: string[];
  save(): Promise<void>;
  setPublic(on: boolean): Promise<void>;
  fork(): Promise<void>;
  /**
   * Starts a new project from `project`: an example (clean) or an imported file (unsaved,
   * so it gets a draft and Save stores it).
   */
  detach(project: Project, name: string, opts?: { unsaved?: boolean }): void;
  showImportErrors(errors: string[]): void;
}

const DRAFT_DELAY_MS = 400;
const storage = () => (typeof localStorage === "undefined" ? undefined : localStorage);

async function api<T>(url: string, init?: RequestInit): Promise<{ status: number; body?: T }> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { "content-type": "application/json" } : undefined,
    cache: "no-store",
  });
  const body = res.status === 204 ? undefined : ((await res.json().catch(() => undefined)) as T);
  return { status: res.status, body };
}

const errorText = (status: number, body: unknown) =>
  status === 401
    ? "Sign in to save projects."
    : ((body as { error?: string } | undefined)?.error ?? `Saving failed (HTTP ${status}).`);

/**
 * The open project: which saved project it is, whether it changed since the last save, and
 * a draft in localStorage so unsaved work survives a reload or a lost connection.
 */
export function useProjectSession({
  store,
  code,
  open,
  initialName,
}: {
  store: CanvasStore;
  code: string;
  /** Puts a project into the canvas and editor. */
  open(project: Project): void;
  initialName: string;
}): ProjectSession {
  const circuit = useStore(store, (s) => s.project);
  const current = (): Project => ({ ...store.getState().project, code });
  const [account, setAccount] = useState<Account>("loading");
  const [id, setId] = useState<string>();
  const [name, setName] = useState(initialName);
  const [owned, setOwned] = useState(true);
  const [isPublic, setIsPublic] = useState(false);
  const [saved, setSaved] = useState(() => snapshot(initialName, current()));
  // The playground renders only in the browser, so the URL is readable here.
  const [busy, setBusy] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    return q.has("project") || q.has("submission");
  });
  const [message, setMessage] = useState<ProjectSession["message"]>();
  const [issues, setIssues] = useState<string[]>([]);
  const keepDraft = useRef(new URLSearchParams(window.location.search).has("example"));
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });

  const now = snapshot(name, { ...circuit, code });
  const dirty = now !== saved;

  // First load: ?project=<id> from the server (or its draft when offline), else the new draft.
  useEffect(() => {
    let live = true;
    void api<{ status: Account }>("/api/account")
      .then((r) => live && setAccount(r.body?.status ?? "off"))
      .catch(() => live && setAccount("off"));

    const wanted = new URLSearchParams(window.location.search).get("project") ?? undefined;
    const s = storage();
    const restore = (key: string, text: string) => {
      const draft = s && loadDraft(s, key);
      if (!draft) return false;
      openRef.current(draft.project);
      setName(draft.name);
      setMessage({ text, tone: "info" });
      return true;
    };
    // ?submission=<id>: a learner's handed-in project, opened read-only by their teacher.
    const submission = new URLSearchParams(window.location.search).get("submission");
    if (!wanted && submission) {
      api<{ name: string; data: Project }>(`/api/submissions/${encodeURIComponent(submission)}`)
        .then(({ status, body }) => {
          if (!live) return;
          if (status !== 200 || !body) {
            setMessage({
              text: "That submission does not exist or is not in one of your classes.",
              tone: "error",
            });
            return;
          }
          setOwned(false);
          setSaved(snapshot(body.name, body.data));
          openRef.current(body.data);
          setName(body.name);
          setMessage({ text: "A learner's submitted project, read-only.", tone: "info" });
        })
        .catch(() => live && setMessage({ text: "Could not load the submission.", tone: "error" }))
        .finally(() => live && setBusy(false));
      return () => {
        live = false;
      };
    }
    if (!wanted) {
      // A link to an example opens that example; the draft stays for the next plain visit.
      if (!new URLSearchParams(window.location.search).has("example"))
        restore(draftKey(undefined), "Restored your unsaved project from this browser.");
      return () => {
        live = false;
      };
    }
    api<ServerProject>(`/api/projects/${encodeURIComponent(wanted)}`)
      .then(({ status, body }) => {
        if (!live) return;
        if (status !== 200 || !body) {
          setMessage({
            text:
              status === 404
                ? "That project does not exist or is private."
                : errorText(status, body),
            tone: "error",
          });
          return;
        }
        setId(body.id);
        setOwned(body.owned);
        setIsPublic(body.isPublic);
        setSaved(snapshot(body.name, body.data));
        if (
          !body.owned ||
          !restore(
            draftKey(body.id),
            "Restored unsaved changes from this browser. Save to keep them.",
          )
        ) {
          openRef.current(body.data);
          setName(body.name);
          if (!body.owned)
            setMessage({
              text: "You are viewing someone else's project. Fork it to save your own copy.",
              tone: "info",
            });
        }
      })
      .catch(() => {
        if (!live) return;
        setId(wanted);
        if (
          !restore(
            draftKey(wanted),
            "You are offline. Showing your unsaved copy from this browser.",
          )
        )
          setMessage({ text: "Could not load the project. Check your connection.", tone: "error" });
      })
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, []);

  // Keep a draft of unsaved work; drop it once everything is saved.
  useEffect(() => {
    const s = storage();
    if (!s || !owned) return;
    const key = draftKey(id);
    if (dirty) keepDraft.current = false;
    if (!dirty) {
      // Opening an example link must not wipe a draft the learner has not looked at yet.
      if (keepDraft.current && !id) return;
      clearDraft(s, key);
      return;
    }
    const t = setTimeout(() => {
      if (!saveDraft(s, key, { name, project: { ...store.getState().project, code } }))
        setMessage({
          text: "This browser could not keep a draft. Save to be safe.",
          tone: "error",
        });
    }, DRAFT_DELAY_MS);
    return () => clearTimeout(t);
  }, [now, dirty, id, owned, name, code, store]);

  /** Makes `p` (just saved or forked) the open project and puts its id in the URL. */
  const adopt = (p: ServerProject, savedSnapshot = snapshot(p.name, p.data)) => {
    const s = storage();
    if (s) clearDraft(s, draftKey(id));
    setId(p.id);
    setOwned(true);
    setIsPublic(p.isPublic);
    setSaved(savedSnapshot);
    const url = new URL(window.location.href);
    url.searchParams.set("project", p.id);
    window.history.replaceState(null, "", url);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setIssues([]);
    try {
      await fn();
    } catch {
      setMessage({
        text: "Could not reach the server. Your draft is kept in this browser.",
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      const data = current();
      const trimmed = name.trim() || "Untitled project";
      const body = JSON.stringify({ name: trimmed, data });
      const r =
        id && owned
          ? await api<ServerProject>(`/api/projects/${id}`, { method: "PATCH", body })
          : await api<ServerProject>("/api/projects", { method: "POST", body });
      if (!r.body || (r.status !== 200 && r.status !== 201)) {
        setMessage({ text: errorText(r.status, r.body), tone: "error" });
        return;
      }
      setName(r.body.name);
      // Compare against what was sent: edits made while the request ran stay unsaved.
      adopt(r.body, snapshot(r.body.name, data));
      setMessage({ text: "Saved.", tone: "info" });
    });

  const setPublic = (on: boolean) => {
    if (!id || !owned) return Promise.resolve();
    // Shown at once; put back if the server refuses.
    setIsPublic(on);
    return run(async () => {
      const r = await api<ServerProject>(`/api/projects/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ isPublic: on }),
      }).catch((e: unknown) => {
        setIsPublic(!on);
        throw e;
      });
      if (r.status !== 200 || !r.body) {
        setIsPublic(!on);
        setMessage({ text: errorText(r.status, r.body), tone: "error" });
        return;
      }
      setIsPublic(r.body.isPublic);
      setMessage({
        text: on
          ? "Anyone with the link can now open this project."
          : "The project is private again.",
        tone: "info",
      });
    });
  };

  const fork = () =>
    run(async () => {
      if (!id) return;
      const r = await api<ServerProject>(`/api/projects/${id}/fork`, {
        method: "POST",
        body: "{}",
      });
      if (r.status !== 201 || !r.body) {
        setMessage({ text: errorText(r.status, r.body), tone: "error" });
        return;
      }
      setName(r.body.name);
      // Local edits made before forking stay on screen and show as unsaved.
      adopt(r.body);
      setMessage({ text: "Forked into your projects.", tone: "info" });
    });

  const detach: ProjectSession["detach"] = (project, newName, opts) => {
    open(project);
    setId(undefined);
    setOwned(true);
    setIsPublic(false);
    setName(newName);
    setSaved(opts?.unsaved ? "" : snapshot(newName, project));
    setMessage(undefined);
    setIssues([]);
    const url = new URL(window.location.href);
    if (url.searchParams.has("project")) {
      url.searchParams.delete("project");
      window.history.replaceState(null, "", url);
    }
  };

  return {
    account,
    id,
    name,
    setName,
    owned,
    isPublic,
    dirty,
    busy,
    message,
    issues,
    save,
    setPublic,
    fork,
    detach,
    showImportErrors(errors) {
      setIssues(errors);
      setMessage({ text: "That file is not a valid IoTSprout project.", tone: "error" });
    },
  };
}
