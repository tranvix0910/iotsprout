"use client";
import { useState } from "react";

/** Copies the page's address, to share the certificate. */
export function CopyLink() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard
          ?.writeText(window.location.href)
          .then(() => setCopied(true))
          .catch(() => setCopied(false))
      }
      className="rounded-md border border-stone-600 px-3 py-1 font-medium text-stone-100 hover:border-stone-400 focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
    >
      {copied ? "Link copied" : "Copy link"}
    </button>
  );
}
