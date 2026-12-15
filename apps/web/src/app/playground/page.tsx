import type { Metadata } from "next";
import Link from "next/link";
import { PlaygroundClient } from "@/features/canvas/PlaygroundClient";

export const metadata: Metadata = {
  title: "Playground",
  description: "Wire a circuit on an Arduino Uno and watch it run in the browser.",
};

export default function PlaygroundPage() {
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center gap-4 border-b border-stone-800 px-4 py-2">
        <Link href="/" className="font-semibold text-sprout">
          IoTSprout
        </Link>
        <h1 className="text-sm text-stone-300">Playground</h1>
      </header>
      <PlaygroundClient />
    </div>
  );
}
