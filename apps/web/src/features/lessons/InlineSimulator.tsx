"use client";
import type { Project } from "@iotsprout/circuit";
import dynamic from "next/dynamic";

// The canvas, web components and simulator worker only exist in the browser.
const Inner = dynamic(() => import("./InlineSimulatorInner"), {
  ssr: false,
  loading: () => <p className="my-3 text-stone-400">Loading the simulator…</p>,
});

/** A small simulator inside a lesson, running a project of the lesson with its precompiled firmware. */
export function InlineSimulator(props: { project: Project; hex: string }) {
  return <Inner {...props} />;
}
