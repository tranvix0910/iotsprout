"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/components/api";
import { input, primary } from "@/components/ui";

/** Join a class with the code from the teacher; `code` comes from a /join?code= link. */
export function JoinForm({ code: initial = "" }: { code?: string }) {
  const router = useRouter();
  const [code, setCode] = useState(initial);
  const [msg, setMsg] = useState<{ text: string; error?: boolean }>();

  const join = async () => {
    const r = await call<{ name: string; already: boolean }>("/api/classes/join", {
      method: "POST",
      body: { code },
    });
    if (!r.ok) return setMsg({ text: r.error, error: true });
    setMsg({
      text: r.data.already ? `You are already in ${r.data.name}.` : `You joined ${r.data.name}.`,
    });
    router.refresh();
  };

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void join();
      }}
    >
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-stone-300">Join code</span>
        <span className="flex gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={40}
            required
            autoComplete="off"
            className={`${input} w-48 font-mono uppercase`}
          />
          <button type="submit" className={primary}>
            Join class
          </button>
        </span>
      </label>
      {msg && (
        <p
          role={msg.error ? "alert" : "status"}
          className={msg.error ? "text-red-400" : "text-sprout"}
        >
          {msg.text}
        </p>
      )}
    </form>
  );
}
