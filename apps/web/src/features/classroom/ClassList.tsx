"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/components/api";
import { input, primary } from "@/components/ui";

export interface ListedClass {
  id: string;
  name: string;
  members: number;
  archived: boolean;
}

export function ClassList({ initial }: { initial: ListedClass[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();

  const create = async () => {
    const r = await call<{ id: string }>("/api/classes", { method: "POST", body: { name } });
    if (!r.ok) return setError(r.error);
    router.push(`/teach/${r.data.id}`);
  };

  return (
    <div className="flex flex-col gap-6">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-stone-300">New class name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            required
            className={`${input} w-64`}
          />
        </label>
        <button type="submit" className={primary}>
          Create class
        </button>
      </form>
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}
      {initial.length === 0 ? (
        <p className="text-stone-400">No classes yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-stone-800" data-testid="class-list">
          {initial.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2">
              <Link href={`/teach/${c.id}`} className="font-medium text-sprout hover:underline">
                {c.name}
              </Link>
              <span className="text-sm text-stone-400">
                {c.members} {c.members === 1 ? "learner" : "learners"}
              </span>
              {c.archived && <span className="rounded bg-stone-800 px-1.5 text-xs">archived</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
