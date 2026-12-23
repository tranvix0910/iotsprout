import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { PlaygroundClient } from "@/features/canvas/PlaygroundClient";

export const metadata: Metadata = {
  title: "Playground",
  description: "Wire a circuit on an Arduino Uno and watch it run in the browser.",
  alternates: { canonical: "/playground" },
};

export default function PlaygroundPage() {
  return (
    <div className="flex h-dvh flex-col">
      <SiteHeader title="Playground" />
      <h1 className="sr-only">Playground</h1>
      <PlaygroundClient />
    </div>
  );
}
