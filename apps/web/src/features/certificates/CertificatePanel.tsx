"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { ProgressSource } from "../lessons/useProgress";

interface Cert {
  id: string;
  name: string;
}

/**
 * Shown when the whole course is done: links the learner's certificate, or lets them claim
 * one with the name to print. Certificates live in the account, so signed-out learners are
 * asked to sign in (their progress moves into the account when they do).
 */
export function CertificatePanel({ course, source }: { course: string; source: ProgressSource }) {
  const [cert, setCert] = useState<Cert | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (source !== "account") return;
    let live = true;
    fetch(`/api/certificates?course=${encodeURIComponent(course)}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ certificate: Cert | null }>) : undefined))
      .then((b) => live && setCert(b ? b.certificate : null))
      .catch(() => live && setCert(null));
    return () => {
      live = false;
    };
  }, [course, source]);

  if (source === "local")
    return (
      <p className="text-sm text-stone-300" data-testid="certificate-panel">
        <Link href="/signin" className="text-sprout underline">
          Sign in
        </Link>{" "}
        to get your certificate. Your progress moves into your account.
      </p>
    );
  if (source !== "account" || cert === undefined) return null;
  if (cert)
    return (
      <p className="text-sm text-stone-300" data-testid="certificate-panel">
        <Link
          href={`/certificates/${cert.id}`}
          className="font-medium text-sprout underline"
          data-testid="certificate-link"
        >
          View your certificate
        </Link>{" "}
        and share its link.
      </p>
    );

  const claim = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const r = await fetch("/api/certificates", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ course, name }),
      });
      const b = (await r.json()) as { certificate?: Cert; error?: string };
      if (b.certificate) setCert(b.certificate);
      else setError(b.error ?? "The certificate could not be issued.");
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void claim(e)}
      className="flex flex-wrap items-end gap-3 rounded-md border border-sprout/40 p-4 text-sm"
      data-testid="certificate-panel"
    >
      <label className="flex flex-col gap-1">
        <span className="text-stone-300">Name on your certificate</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={80}
          autoComplete="name"
          className="rounded-md border border-stone-600 bg-stone-900 px-2 py-1 text-stone-100"
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="rounded-md bg-sprout px-3 py-1.5 font-medium text-ink hover:bg-sprout-deep focus-visible:ring-2 focus-visible:ring-signal focus-visible:outline-none disabled:opacity-60"
      >
        {busy ? "Issuing…" : "Get my certificate"}
      </button>
      {error && (
        <p role="alert" className="basis-full text-red-400">
          {error}
        </p>
      )}
    </form>
  );
}
