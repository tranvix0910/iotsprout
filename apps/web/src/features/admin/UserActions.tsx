"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/components/api";
import { button, input, primary } from "@/components/ui";
import type { Role } from "@/db/schema";

/** Role change and suspend/unsuspend, each with the reason the audit log keeps. */
export function UserActions({
  id,
  role,
  suspended,
  self,
  pinned,
}: {
  id: string;
  role: Role;
  suspended: boolean;
  self: boolean;
  pinned: boolean;
}) {
  const router = useRouter();
  const [next, setNext] = useState<Role>(role);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);

  if (self)
    return <p className="text-stone-400">This is your account; another admin can change it.</p>;
  if (pinned)
    return <p className="text-stone-400">This admin is listed in ADMIN_EMAILS on the server.</p>;

  const send = async (body: { role?: Role; suspended?: boolean }, done: string) => {
    setBusy(true);
    const r = await call(`/api/admin/users/${id}`, { method: "PATCH", body: { ...body, reason } });
    setBusy(false);
    if (!r.ok) return setMsg({ text: r.error, error: true });
    setMsg({ text: done });
    setReason("");
    router.refresh();
  };

  return (
    <section className="flex flex-col gap-3 rounded-md border border-stone-800 p-4">
      <h2 className="text-lg font-semibold">Actions</h2>
      <label className="flex flex-col gap-1">
        <span className="text-stone-300">Reason (kept in the audit log)</span>
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          className={input}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="role" className="text-stone-300">
          Role
        </label>
        <select
          id="role"
          value={next}
          onChange={(e) => setNext(e.target.value as Role)}
          className={input}
        >
          <option value="learner">Learner</option>
          <option value="teacher">Teacher</option>
          <option value="admin">Admin</option>
        </select>
        <button
          type="button"
          className={primary}
          disabled={busy || next === role}
          onClick={() => void send({ role: next }, `Role changed to ${next}.`)}
        >
          Change role
        </button>
        <button
          type="button"
          className={button}
          disabled={busy}
          onClick={() =>
            void send(
              { suspended: !suspended },
              suspended ? "Account restored." : "Account suspended.",
            )
          }
        >
          {suspended ? "Unsuspend" : "Suspend"}
        </button>
      </div>
      {msg && (
        <p
          role={msg.error ? "alert" : "status"}
          className={msg.error ? "text-red-400" : "text-stone-300"}
        >
          {msg.text}
        </p>
      )}
    </section>
  );
}
