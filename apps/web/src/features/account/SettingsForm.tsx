"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/components/api";
import { button, input, primary } from "@/components/ui";

export interface SettingsValues {
  handle: string | null;
  name: string | null;
  email: string | null;
  image: string | null;
  avatar: "initials" | "picture";
  profilePublic: boolean;
  profileShowCourses: boolean;
  profileShowProjects: boolean;
  emailClassUpdates: boolean;
  emailNews: boolean;
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange(v: boolean): void;
}) {
  return (
    <label className="flex items-center gap-2">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-sprout"
      />
      {label}
    </label>
  );
}

/** Profile, privacy and email settings, then data export and account deletion. */
export function SettingsForm({ initial }: { initial: SettingsValues }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState<{ text: string; error?: boolean }>();
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof SettingsValues>(k: K, x: SettingsValues[K]) =>
    setV((s) => ({ ...s, [k]: x }));

  const save = async () => {
    setBusy(true);
    const r = await call<SettingsValues>("/api/me/settings", {
      method: "PATCH",
      body: {
        handle: v.handle?.trim() ? v.handle.trim() : null,
        name: v.name ?? null,
        avatar: v.avatar,
        profilePublic: v.profilePublic,
        profileShowCourses: v.profileShowCourses,
        profileShowProjects: v.profileShowProjects,
        emailClassUpdates: v.emailClassUpdates,
        emailNews: v.emailNews,
      },
    });
    setBusy(false);
    if (!r.ok) return setMsg({ text: r.error, error: true });
    setV(r.data);
    setMsg({ text: "Settings saved." });
  };

  const remove = async () => {
    if (!window.confirm("Delete your account and everything in it? This cannot be undone.")) return;
    setBusy(true);
    const r = await call("/api/me", { method: "DELETE", body: { confirm } });
    setBusy(false);
    if (!r.ok) return setMsg({ text: r.error, error: true });
    router.push("/");
    router.refresh(); // the header drops the deleted session
  };

  return (
    <div className="flex flex-col gap-8 text-sm">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Profile</h2>
          <label className="flex flex-col gap-1">
            <span className="text-stone-300">Display name</span>
            <input
              value={v.name ?? ""}
              onChange={(e) => set("name", e.target.value)}
              maxLength={60}
              className={`${input} w-72`}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-stone-300">Handle (your profile is at /u/handle)</span>
            <input
              value={v.handle ?? ""}
              onChange={(e) => set("handle", e.target.value)}
              maxLength={30}
              pattern="[a-zA-Z][a-zA-Z0-9\-]{2,29}"
              className={`${input} w-72`}
            />
          </label>
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-stone-300">Avatar</legend>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="avatar"
                checked={v.avatar === "initials"}
                onChange={() => set("avatar", "initials")}
                className="accent-sprout"
              />
              Initials
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="avatar"
                checked={v.avatar === "picture"}
                disabled={!v.image}
                onChange={() => set("avatar", "picture")}
                className="accent-sprout"
              />
              Picture from my sign-in account{!v.image && " (none available)"}
            </label>
          </fieldset>
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Public profile</h2>
          <Check
            label="Make my profile public"
            checked={v.profilePublic}
            onChange={(x) => set("profilePublic", x)}
          />
          <Check
            label="Show my completed courses"
            checked={v.profileShowCourses}
            onChange={(x) => set("profileShowCourses", x)}
          />
          <Check
            label="Show my public projects"
            checked={v.profileShowProjects}
            onChange={(x) => set("profileShowProjects", x)}
          />
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Email</h2>
          <Check
            label="Updates from my classes"
            checked={v.emailClassUpdates}
            onChange={(x) => set("emailClassUpdates", x)}
          />
          <Check
            label="News about IoTSprout"
            checked={v.emailNews}
            onChange={(x) => set("emailNews", x)}
          />
        </section>
        <div>
          <button type="submit" className={primary} disabled={busy}>
            Save settings
          </button>
        </div>
      </form>
      {msg && (
        <p
          role={msg.error ? "alert" : "status"}
          className={msg.error ? "text-red-400" : "text-stone-300"}
        >
          {msg.text}
        </p>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Your data</h2>
        <p className="text-stone-400">Download everything stored about you as a JSON file.</p>
        <div>
          <a href="/api/me/export" className={button} download>
            Export my data
          </a>
        </div>
      </section>
      <section className="flex flex-col gap-2 rounded-md border border-red-400/40 p-4">
        <h2 className="text-lg font-semibold">Delete my account</h2>
        <p className="text-stone-400">
          Removes your projects, progress, quiz answers, class memberships and the classes you
          teach. Admin audit entries about you are kept without your name.
        </p>
        <label className="flex flex-col gap-1">
          <span className="text-stone-300">
            Type {v.email ? "your email address" : '"delete my account"'} to confirm
          </span>
          <input
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={`${input} w-72`}
          />
        </label>
        <div>
          <button
            type="button"
            className={`${button} border-red-400 text-red-300`}
            disabled={busy || !confirm}
            onClick={() => void remove()}
          >
            Delete my account
          </button>
        </div>
      </section>
    </div>
  );
}
