"use client";
import dynamic from "next/dynamic";

// The canvas, web components and simulator worker only exist in the browser.
export const PlaygroundClient = dynamic(() => import("./Playground"), {
  ssr: false,
  loading: () => <p className="p-6 text-stone-400">Loading the playground…</p>,
});
