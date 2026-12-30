"use client";
import type { Project } from "@iotsprout/circuit";
import Link from "next/link";
import { useRef, useState } from "react";
import { ReportButton } from "../admin/ReportButton";
import type { ProjectSession } from "./useProjectSession";
import { exportFileName, nameFromFileName, parseProjectFile } from "./validate";

/** Name, Save, Share, Fork, Export and Import for the open project. */
export function ProjectBar({
  session: s,
  current,
}: {
  session: ProjectSession;
  current(): Project;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const canSave = s.account === "signed-in" && s.owned;
  const shareUrl =
    s.id && typeof window !== "undefined"
      ? `${window.location.origin}/playground?project=${s.id}`
      : "";

  const exportFile = () => {
    const blob = new Blob([JSON.stringify(current(), null, 2) + "\n"], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = exportFileName(s.name);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 0);
  };

  const importFile = async (f: File) => {
    const r = parseProjectFile(await f.text());
    if (!r.ok) s.showImportErrors(r.errors);
    else s.detach(r.project, nameFromFileName(f.name), { unsaved: true });
  };

  const copy = async () => {
    await navigator.clipboard?.writeText(shareUrl).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      className="flex flex-wrap items-center gap-2 border-b border-stone-800 px-4 py-2 text-sm"
      data-testid="project-bar"
    >
      <label htmlFor="project-name" className="sr-only">
        Project name
      </label>
      <input
        id="project-name"
        value={s.name}
        maxLength={100}
        readOnly={!s.owned}
        onChange={(e) => s.setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && canSave) void s.save();
        }}
        className="w-48 rounded-md border border-stone-600 bg-stone-900 px-2 py-1 text-stone-100 read-only:border-transparent"
      />
      <span data-testid="save-state" className="text-stone-400">
        {!s.owned ? "Read-only" : s.dirty ? "Unsaved changes" : s.id ? "Saved" : ""}
      </span>
      {canSave && (
        <button
          type="button"
          onClick={() => void s.save()}
          disabled={s.busy}
          className="pixel-button px-[13px] py-[5px] font-medium disabled:opacity-50"
        >
          Save
        </button>
      )}
      {s.account === "signed-out" && (
        <Link
          href={`/signin?callbackUrl=${encodeURIComponent(
            s.id ? `/playground?project=${s.id}` : "/playground",
          )}`}
          className={button}
        >
          Sign in to save
        </Link>
      )}
      {!s.owned && s.id && s.account === "signed-in" && (
        <button type="button" onClick={() => void s.fork()} disabled={s.busy} className={button}>
          Fork
        </button>
      )}
      {!s.owned && s.id && s.account === "signed-in" && (
        <ReportButton target={{ projectId: s.id }} signedIn />
      )}
      {!s.owned && s.account === "signed-out" && (
        <span className="text-stone-400">Sign in to fork it.</span>
      )}
      {canSave && s.id && (
        <label className="flex items-center gap-1 text-stone-300">
          <input
            type="checkbox"
            checked={s.isPublic}
            disabled={s.busy}
            onChange={(e) => void s.setPublic(e.target.checked)}
            className="accent-sprout"
          />
          Public link
        </label>
      )}
      {s.isPublic && shareUrl && (
        <button type="button" onClick={() => void copy()} className={button} title={shareUrl}>
          {copied ? "Link copied" : "Copy link"}
        </button>
      )}
      <span className="ml-auto flex gap-2">
        <button type="button" onClick={exportFile} className={button}>
          Export
        </button>
        <button type="button" onClick={() => file.current?.click()} className={button}>
          Import
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          className="hidden"
          data-testid="import-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importFile(f);
          }}
        />
      </span>
      {s.message && (
        <p
          role={s.message.tone === "error" ? "alert" : "status"}
          data-testid="project-message"
          className={`basis-full ${s.message.tone === "error" ? "text-red-400" : "text-stone-400"}`}
        >
          {s.message.text}
        </p>
      )}
      {s.issues.length > 0 && (
        <ul
          className="basis-full list-disc pl-5 font-mono text-xs text-red-300"
          data-testid="import-issues"
        >
          {s.issues.slice(0, 10).map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

const button =
  "rounded-md border border-stone-600 px-3 py-1 font-medium disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none";
