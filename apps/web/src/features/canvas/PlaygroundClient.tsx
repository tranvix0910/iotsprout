"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const loading = () => <p className="p-6 text-stone-400">Loading the playground…</p>;

// The canvas, web components and simulator worker only exist in the browser.
const Playground = dynamic(() => import("./Playground"), { ssr: false, loading });

/**
 * Next keeps a left page mounted but hidden, with its effects cleaned up. The playground reads
 * the URL once, so it is dropped on leaving and opens fresh for the URL of the next visit.
 */
export function PlaygroundClient() {
  const [visiting, setVisiting] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- effects follow page visibility
    setVisiting(true);
    return () => setVisiting(false);
  }, []);
  return visiting ? <Playground /> : loading();
}
